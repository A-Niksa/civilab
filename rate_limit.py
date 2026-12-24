"""Atomic short-window rate limits, with a PostgreSQL fallback when no Redis socket is configured."""

import hashlib
import os

SOCKET = os.environ.get('CIVILAB_REDIS_SOCKET', '')
REDIS = None
SCRIPT = """
local count = redis.call('INCR', KEYS[1])
if count == 1 then
    redis.call('EXPIRE', KEYS[1], ARGV[1])
end
return {count, redis.call('TTL', KEYS[1])}
"""
SCHEMA = """
CREATE TABLE IF NOT EXISTS rate_limits (
    key TEXT PRIMARY KEY, expires BIGINT NOT NULL, count INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS rate_expiry ON rate_limits(expires);
"""

if SOCKET:
    from redis import Redis
    from redis.backoff import NoBackoff
    from redis.exceptions import RedisError
    from redis.retry import Retry

    REDIS = Redis(unix_socket_path=SOCKET, socket_timeout=0.4, socket_connect_timeout=0.4,
                  retry=Retry(NoBackoff(), 0), max_connections=12)


class RateError(Exception):
    def __init__(self, status, message, retry_after=None):
        self.status, self.message, self.retry_after = status, message, retry_after


def enforce(db, scope, identity, limit, seconds, now, message=None):
    digest = hashlib.sha256(str(identity).encode()).hexdigest()[:32]
    key = f'civilab:rate:v1:{scope}:{digest}'
    if REDIS is not None:
        try:
            count, ttl = REDIS.eval(SCRIPT, 1, key, seconds)
        except RedisError:
            raise RateError(503, 'سرویس کنترل درخواست‌ها در دسترس نیست. کمی بعد دوباره امتحان کنید.') from None
    else:
        db.execute('DELETE FROM rate_limits WHERE expires<=%s', (now,))
        row = db.execute(
            'INSERT INTO rate_limits(key,expires,count) VALUES (%s,%s,1) '
            'ON CONFLICT(key) DO UPDATE SET count=rate_limits.count+1 RETURNING count, expires', (key, now + seconds)
        ).fetchone()
        count, ttl = row['count'], row['expires'] - now
        db.commit()
    if count > limit:
        raise RateError(429, message or 'تعداد درخواست‌ها زیاد است. کمی بعد دوباره امتحان کنید.', max(1, ttl))
