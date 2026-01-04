/**
 * Upstash Redis REST API 连接封装
 * 模块化版本 v7.5.0
 * 使用 CommonJS 语法兼容 Vercel
 */
const { Redis } = require('@upstash/redis');

const redis = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL,
  token: process.env.UPSTASH_REDIS_REST_TOKEN,
});

const kv = {
  // 获取原始redis实例用于pipeline
  getRedis() {
    return redis;
  },

  // 批量获取多个hash的所有字段
  async mhgetall(keys) {
    if (!keys || keys.length === 0) return {};
    try {
      const pipeline = redis.pipeline();
      for (const key of keys) {
        pipeline.hgetall(key);
      }
      const results = await pipeline.exec();
      const map = {};
      keys.forEach((key, index) => {
        const data = results[index];
        map[key] = (data && Object.keys(data).length > 0) ? data : null;
      });
      return map;
    } catch (e) {
      console.error('Redis MHGETALL error:', e);
      // 降级为逐个查询
      const map = {};
      for (const key of keys) {
        map[key] = await kv.hgetall(key);
      }
      return map;
    }
  },

  async hgetall(key) {
    try {
      const data = await redis.hgetall(key);
      if (!data || Object.keys(data).length === 0) return null;
      return data;
    } catch (e) {
      console.error('Redis HGETALL error:', e);
      return null;
    }
  },

  async hset(key, data) {
    try {
      await redis.hset(key, data);
      return 'OK';
    } catch (e) {
      console.error('Redis HSET error:', e);
      throw e;
    }
  },

  async hget(key, field) {
    try {
      return await redis.hget(key, field);
    } catch (e) {
      console.error('Redis HGET error:', e);
      return null;
    }
  },

  async hincrby(key, field, increment) {
    try {
      return await redis.hincrby(key, field, increment);
    } catch (e) {
      console.error('Redis HINCRBY error:', e);
      throw e;
    }
  },

  async smembers(key) {
    try {
      return await redis.smembers(key) || [];
    } catch (e) {
      console.error('Redis SMEMBERS error:', e);
      return [];
    }
  },

  async sadd(key, member) {
    try {
      return await redis.sadd(key, member);
    } catch (e) {
      console.error('Redis SADD error:', e);
      throw e;
    }
  },

  async srem(key, member) {
    try {
      return await redis.srem(key, member);
    } catch (e) {
      console.error('Redis SREM error:', e);
      throw e;
    }
  },

  async sismember(key, member) {
    try {
      return await redis.sismember(key, member);
    } catch (e) {
      console.error('Redis SISMEMBER error:', e);
      return 0;
    }
  },

  async lpush(key, ...values) {
    try {
      return await redis.lpush(key, ...values);
    } catch (e) {
      console.error('Redis LPUSH error:', e);
      throw e;
    }
  },

  async lrange(key, start, stop) {
    try {
      return await redis.lrange(key, start, stop) || [];
    } catch (e) {
      console.error('Redis LRANGE error:', e);
      return [];
    }
  },

  async llen(key) {
    try {
      return await redis.llen(key) || 0;
    } catch (e) {
      console.error('Redis LLEN error:', e);
      return 0;
    }
  },

  async del(key) {
    try {
      return await redis.del(key);
    } catch (e) {
      console.error('Redis DEL error:', e);
      throw e;
    }
  },

  async get(key) {
    try {
      return await redis.get(key);
    } catch (e) {
      console.error('Redis GET error:', e);
      return null;
    }
  },

  async set(key, value, options) {
    try {
      if (options && options.ex) {
        return await redis.set(key, value, { ex: options.ex });
      }
      return await redis.set(key, value);
    } catch (e) {
      console.error('Redis SET error:', e);
      throw e;
    }
  },

  async exists(key) {
    try {
      return await redis.exists(key);
    } catch (e) {
      console.error('Redis EXISTS error:', e);
      return 0;
    }
  },

  async keys(pattern) {
    try {
      return await redis.keys(pattern) || [];
    } catch (e) {
      console.error('Redis KEYS error:', e);
      return [];
    }
  }
};

const crypto = {
  generateToken() {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    let token = '';
    for (let i = 0; i < 64; i++) {
      token += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return token;
  },
  randomUUID() {
    // 生成 UUID v4 格式
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
      const r = Math.random() * 16 | 0;
      const v = c === 'x' ? r : (r & 0x3 | 0x8);
      return v.toString(16);
    });
  }
};

module.exports = { kv, crypto };
