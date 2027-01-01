"""
This module provides a decorator for caching function results.
"""

import datetime
import functools
import logging
import re
import redis
import os
import time
import json

logging = logging.getLogger(__name__)

## Read from the environment variable
REDIS_HOST = os.getenv("REDIS_HOST", "localhost")
REDIS_PORT = int(os.getenv("REDIS_PORT", 6379))


def connect_redis():
    """In Docker (REDIS_HOST is set) wait for Redis, as both start together after a reboot."""
    client = redis.Redis(host=REDIS_HOST, port=REDIS_PORT, db=0)
    attempts = 30 if "REDIS_HOST" in os.environ else 1
    for attempt in range(1, attempts + 1):
        try:
            client.ping()
            logging.info("redis connection ok")
            return client
        except redis.exceptions.ConnectionError:
            logging.warning("redis connection error %s:%s", REDIS_HOST, REDIS_PORT)
            if attempt < attempts:
                time.sleep(2)
            elif attempts > 1:
                raise  # Docker restarts the container and tries again
    return None


redis_client = connect_redis()


SHORT_CACHE = 5 * 60
LONG_CACHE = 30 * 24 * 60 * 60


def cache_seconds(key: str, result) -> int:
    """Lists saved on earlier days never change, so they can be kept much longer."""
    found = re.search(r"\d{4}-\d{2}-\d{2}", key)
    today = datetime.datetime.now(datetime.timezone.utc).date().isoformat()
    return LONG_CACHE if result and found and found.group() < today else SHORT_CACHE


def cache_results(func):
    cache = {}

    @functools.wraps(func)
    def wrapper(*args):
        ## strip off object address
        try:
            key = f"{func.__name__}:{str(args[1:])}"
        except IndexError:
            key = f"{func.__name__}:"
        if redis_client is not None:
            try:
                result_str = redis_client.get(key)
                if result_str is not None and len(result_str) > 0:
                    result = json.loads(result_str)  # Convert to dict
                    logging.info("redis cache hit for %s", key)
                    return result
                else:
                    logging.info("redis cache miss for %s", key)
            except redis.exceptions.RedisError as e:
                logging.error("redis read failed for %s: %s", key, e)
            except json.decoder.JSONDecodeError as e:
                logging.error("JSONDecodeError error %s: %s", key, e)

        if redis_client is None:
            result, expires = cache.get(args, (None, 0))
            if time.time() < expires:
                logging.info("in-memory cache hit for %s", key)
                return result
            logging.info("in-memory cache miss for %s", key)
            result = func(*args)
            cache[args] = (result, time.time() + cache_seconds(key, result))
            return result

        result = func(*args)
        try:
            seconds = cache_seconds(key, result)
            redis_client.set(key, json.dumps(result), ex=seconds)
            logging.info("redis cached %s for %s seconds", key, seconds)
        except redis.exceptions.RedisError as e:
            logging.error("redis write failed for %s: %s", key, e)
        return result

    return wrapper
