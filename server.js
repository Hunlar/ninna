import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import pg from 'pg';

const { Pool } = pg;
const app = express();
const port = process.env.PORT || 3000;
const root = path.dirname(fileURLToPath(import.meta.url));
const FOUNDER_ID = '8658946296';
const pool = process.env.DATABASE_URL ? new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL.includes('localhost') ? false : { rejectUnauthorized: false }
}) : null;

app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(root, 'dist')));

function verifyInitData(initData) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) throw new Error('Bot token sunucuda tanımlı değil.');
  const params = new URLSearchParams(initData);
  const receivedHash = params.get('hash');
  if (!receivedHash) throw new Error('Telegram imzası bulunamadı.');
  params.delete('hash');
  const dataCheckString = [...params.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k,v]) => `${k}=${v}`).join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update(token).digest();
  const calculated = crypto.createHmac('sha256', secret).update(dataCheckString).digest('hex');
  const a = Buffer.from(calculated, 'hex'); const b = Buffer.from(receivedHash, 'hex');
  if (a.length !== b.length || !crypto.timingSafeEqual(a,b)) throw new Error('Telegram imzası geçersiz.');
  const authDate = Number(params.get('auth_date') || 0);
  if (!authDate || Date.now()/1000 - authDate > 86400) throw new Error('Telegram oturumu geçersiz veya süresi dolmuş.');
  return JSON.parse(params.get('user') || '{}');
}

async function ensureSchema() {
  if (!pool) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS app_users (
      telegram_id BIGINT PRIMARY KEY,
      username TEXT,
      first_name TEXT NOT NULL DEFAULT '',
      photo_url TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS app_notifications (
      id BIGSERIAL PRIMARY KEY,
      recipient_id BIGINT NOT NULL REFERENCES app_users(telegram_id) ON DELETE CASCADE,
      actor_id BIGINT REFERENCES app_users(telegram_id) ON DELETE SET NULL,
      type TEXT NOT NULL,
      message TEXT NOT NULL,
      is_read BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS user_follows (
      follower_id BIGINT NOT NULL REFERENCES app_users(telegram_id) ON DELETE CASCADE,
      following_id BIGINT NOT NULL REFERENCES app_users(telegram_id) ON DELETE CASCADE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (follower_id, following_id),
      CHECK (follower_id <> following_id)
    );
    INSERT INTO app_users (telegram_id, username, first_name)
    VALUES (${FOUNDER_ID}, 'adsizbey06', 'Kızıl Sancak Team')
    ON CONFLICT (telegram_id) DO UPDATE SET username=EXCLUDED.username;
  `);
}

app.post('/api/auth/telegram', async (req,res) => {
  try {
    if (!pool) return res.status(503).json({error:'Otomatik takip için Heroku PostgreSQL veritabanı henüz bağlanmadı.'});
    const initData = req.body?.initData;
    if (!initData) return res.status(401).json({error:'Telegram verisi gerekli.'});
    const user = verifyInitData(initData);
    if (!user.id) return res.status(401).json({error:'Telegram kullanıcı kimliği bulunamadı.'});
    await ensureSchema();
    await pool.query(
      'INSERT INTO app_users (telegram_id, username, first_name, photo_url, last_seen_at) VALUES ($1,$2,$3,$4,NOW()) ON CONFLICT (telegram_id) DO UPDATE SET username=EXCLUDED.username, first_name=EXCLUDED.first_name, photo_url=EXCLUDED.photo_url, last_seen_at=NOW()',
      [String(user.id), user.username || null, user.first_name || '', user.photo_url || null]
    );
    let autoFollowed = false;
    if (String(user.id) !== FOUNDER_ID) {
      const result = await pool.query(
        'INSERT INTO user_follows (follower_id, following_id) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING follower_id',
        [String(user.id), FOUNDER_ID]
      );
      autoFollowed = result.rowCount > 0;
    }
    const counts = await pool.query(
      'SELECT (SELECT COUNT(*) FROM user_follows WHERE following_id=$1)::int AS followers, (SELECT COUNT(*) FROM user_follows WHERE follower_id=$1)::int AS following',
      [FOUNDER_ID]
    );
    return res.json({ok:true,user:{id:String(user.id),first_name:user.first_name,username:user.username||null,photo_url:user.photo_url||null},founder:{id:FOUNDER_ID,username:'adsizbey06'},autoFollowed,founderFollowers:counts.rows[0].followers});
  } catch (error) {
    console.error('Telegram auth/follow error:', error);
    return res.status(401).json({error:error.message || 'Giriş doğrulanamadı.'});
  }
});

app.post('/api/notifications', async (req,res) => {
  try {
    if (!pool) return res.status(503).json({error:'Bildirimler için veritabanı bağlantısı gerekli.'});
    const user = verifyInitData(req.body?.initData || '');
    await ensureSchema();
    const result = await pool.query(
      `SELECT n.id, n.type, n.message, n.is_read, n.created_at,
              u.telegram_id AS actor_id, u.username AS actor_username, u.first_name AS actor_name, u.photo_url AS actor_photo
       FROM app_notifications n
       LEFT JOIN app_users u ON u.telegram_id=n.actor_id
       WHERE n.recipient_id=$1
       ORDER BY n.created_at DESC LIMIT 100`,
      [String(user.id)]
    );
    await pool.query('UPDATE app_notifications SET is_read=TRUE WHERE recipient_id=$1 AND is_read=FALSE',[String(user.id)]);
    return res.json({ok:true,notifications:result.rows});
  } catch (error) {
    console.error('Notification fetch error:', error);
    return res.status(401).json({error:error.message || 'Bildirimler alınamadı.'});
  }
});

app.get('/api/health', async (_req,res) => res.json({ok:true,app:'Eltiler Media Müzik',database:Boolean(pool)}));
app.get('*', (_req,res) => res.sendFile(path.join(root,'dist','index.html')));
app.listen(port, () => console.log(`Eltiler Media Müzik listening on ${port}`));
