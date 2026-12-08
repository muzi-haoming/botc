"""存储：PostgreSQL（环境变量 DATABASE_URL，如 postgresql+psycopg://botc:密码@db:5432/botc）。
没配置时用 SQLite 文件 data/botc.db —— 同一套表、同一份代码，start.bat 本地一键启动不用另装数据库。

表：
  rooms   房间：密钥、当前第几局 gid、meta（意图等）、更新时间（过期清理用）
  seats   座位：玩家昵称 + nonce（换 nonce = 旧链接失效）；主键 (room_id, seat) 保证一个座位只能一个人占
  events  对局事件日志：(room_id, gid, idx) -> 事件 JSON；当前状态 = 重放该局全部事件
  recs    推荐展示 / 采用记录
"""
import json
import os
import time
from datetime import datetime, timezone
from pathlib import Path

from dotenv import load_dotenv
from sqlalchemy import (JSON, BigInteger, Column, DateTime, Integer, MetaData, String, Table, create_engine, delete,
                        func, insert, select, update)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.exc import IntegrityError, OperationalError

load_dotenv()  # DATABASE_URL 也可以写在 backend/.env
URL = os.getenv("DATABASE_URL") or f"sqlite:///{Path(__file__).parent / 'data' / 'botc.db'}"
J = JSON().with_variant(JSONB(), "postgresql")
NOW = DateTime(timezone=True)

md = MetaData()
rooms = Table(
    "rooms", md,
    Column("id", String(6), primary_key=True),
    Column("st_secret", String(64), nullable=False),
    Column("game_secret", String(64), nullable=False),
    Column("gid", Integer, nullable=False),
    Column("meta", J, nullable=False),
    Column("created_at", NOW, server_default=func.now(), nullable=False),
    Column("updated_at", NOW, server_default=func.now(), nullable=False, index=True),
)
seats = Table(
    "seats", md,
    Column("room_id", String(6), primary_key=True),
    Column("seat", Integer, primary_key=True),
    Column("name", String(32), nullable=False),
    Column("nonce", String(16), nullable=False),
)
events = Table(
    "events", md,
    Column("room_id", String(6), primary_key=True),
    Column("gid", Integer, primary_key=True),
    Column("idx", Integer, primary_key=True),
    Column("ev", J, nullable=False),
)
recs = Table(
    "recs", md,
    Column("id", BigInteger().with_variant(Integer, "sqlite"), primary_key=True, autoincrement=True),
    Column("room_id", String(6), nullable=False, index=True),
    Column("gid", Integer, nullable=False),
    Column("data", J, nullable=False),
    Column("created_at", NOW, server_default=func.now(), nullable=False),
)


def _json(o):
    return json.dumps(o, ensure_ascii=False, default=str)


def _engine():
    if URL.startswith("sqlite"):
        Path(URL.split("///", 1)[1]).parent.mkdir(parents=True, exist_ok=True)
        return create_engine(URL, connect_args={"check_same_thread": False}, json_serializer=_json)
    return create_engine(URL, pool_pre_ping=True, pool_size=5, max_overflow=5, json_serializer=_json)


engine = _engine()
for attempt in range(30):  # Docker 里数据库可能比后端晚几秒就绪
    try:
        md.create_all(engine)  # ponytail: 只建表不迁移；表结构要改时再上 Alembic
        break
    except OperationalError:
        if attempt == 29:
            raise
        time.sleep(1)


# ---------------- 房间 ----------------
def create_room(rid, st_secret, game_secret, meta):
    with engine.begin() as c:
        c.execute(insert(rooms).values(id=rid, st_secret=st_secret, game_secret=game_secret, gid=1, meta=meta))


def get_room(rid):
    with engine.connect() as c:
        r = c.execute(select(rooms).where(rooms.c.id == rid)).mappings().first()
    return dict(r) if r else None


def touch(c, rid):
    c.execute(update(rooms).where(rooms.c.id == rid).values(updated_at=func.now()))


def set_meta(rid, meta):
    with engine.begin() as c:
        c.execute(update(rooms).where(rooms.c.id == rid).values(meta=meta, updated_at=func.now()))


def next_game(rid):
    """新开一局：gid + 1（旧局事件留在库里），返回新的 gid。"""
    with engine.begin() as c:
        c.execute(update(rooms).where(rooms.c.id == rid).values(gid=rooms.c.gid + 1, updated_at=func.now()))
        return c.execute(select(rooms.c.gid).where(rooms.c.id == rid)).scalar_one()


def count_rooms():
    with engine.connect() as c:
        return c.execute(select(func.count()).select_from(rooms)).scalar_one()


def delete_room(rid):
    with engine.begin() as c:
        for t in (events, seats, recs):
            c.execute(delete(t).where(t.c.room_id == rid))
        c.execute(delete(rooms).where(rooms.c.id == rid))


def expired_rooms(days):
    """很久没动静的房间。在 Python 里比较：SQLite 的时间不带时区（是 UTC），两种库的时间运算写法也不同。"""
    now = datetime.now(timezone.utc)
    with engine.connect() as c:
        rows = c.execute(select(rooms.c.id, rooms.c.updated_at)).all()
    return [rid for rid, t in rows if (now - (t if t.tzinfo else t.replace(tzinfo=timezone.utc))).total_seconds() > days * 86400]


# ---------------- 座位 ----------------
def get_seats(rid):
    with engine.connect() as c:
        rows = c.execute(select(seats).where(seats.c.room_id == rid)).mappings().all()
    return {r["seat"]: {"name": r["name"], "nonce": r["nonce"]} for r in rows}


def add_seat(rid, seat, name, nonce):
    """占座。座位已被占返回 False（主键冲突，并发抢同一个座位也只有一个人成功）。"""
    try:
        with engine.begin() as c:
            c.execute(insert(seats).values(room_id=rid, seat=seat, name=name, nonce=nonce))
            touch(c, rid)
        return True
    except IntegrityError:
        return False


def remove_seat(rid, seat):
    with engine.begin() as c:
        c.execute(delete(seats).where(seats.c.room_id == rid, seats.c.seat == seat))
        touch(c, rid)


# ---------------- 事件 ----------------
def get_events(rid, gid):
    with engine.connect() as c:
        return list(c.execute(select(events.c.ev).where(events.c.room_id == rid, events.c.gid == gid)
                              .order_by(events.c.idx)).scalars())


class EventStore:
    """Game 用的持久化：先写库，成功后 Game 才改内存状态。"""

    def __init__(self, rid, gid):
        self.rid, self.gid = rid, gid

    def append(self, idx, ev):
        with engine.begin() as c:
            c.execute(insert(events).values(room_id=self.rid, gid=self.gid, idx=idx, ev=ev))
            touch(c, self.rid)

    def pop(self, idx):
        with engine.begin() as c:
            c.execute(delete(events).where(events.c.room_id == self.rid, events.c.gid == self.gid, events.c.idx == idx))
            touch(c, self.rid)


# ---------------- 推荐记录 ----------------
def add_rec(rid, gid, data):
    with engine.begin() as c:
        c.execute(insert(recs).values(room_id=rid, gid=gid, data=data))


def get_recs(rid, gid):
    with engine.connect() as c:
        return list(c.execute(select(recs.c.data).where(recs.c.room_id == rid, recs.c.gid == gid)
                              .order_by(recs.c.id)).scalars())
