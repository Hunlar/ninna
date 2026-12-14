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

app.use(express.json({ limit: '7mb' }));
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
    CREATE TABLE IF NOT EXISTS app_posts (
      id BIGSERIAL PRIMARY KEY,
      author_id BIGINT NOT NULL REFERENCES app_users(telegram_id) ON DELETE CASCADE,
      text TEXT NOT NULL DEFAULT '',
      kind TEXT NOT NULL CHECK (kind IN ('note','image','video','audio','youtube')),
      media TEXT,
      youtube_id TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS app_posts_created_idx ON app_posts(created_at DESC);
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

app.get('/api/posts', async (_req,res) => {
  try {
    if (!pool) return res.status(503).json({error:'Gönderi veritabanı henüz bağlanmadı.'});
    await ensureSchema();
    const result = await pool.query(
      `SELECT p.id::text, p.text, p.kind, p.media, p.youtube_id AS "youtubeId", 0 AS likes, '[]'::json AS comments,
              EXTRACT(EPOCH FROM p.created_at)*1000 AS created,
              u.telegram_id::text AS "authorId", u.first_name AS name,
              COALESCE('@'||u.username, '@kullanici') AS handle, u.photo_url AS "photoUrl"
       FROM app_posts p JOIN app_users u ON u.telegram_id=p.author_id
       ORDER BY p.created_at DESC LIMIT 100`
    );
    return res.json({ok:true,posts:result.rows});
  } catch (error) {
    console.error('Posts list error:', error);
    return res.status(500).json({error:'Gönderiler yüklenemedi.'});
  }
});

app.post('/api/posts', async (req,res) => {
  try {
    if (!pool) return res.status(503).json({error:'Gönderi veritabanı henüz bağlanmadı.'});
    const user = verifyInitData(req.body?.initData || '');
    await ensureSchema();
    await pool.query(
      'INSERT INTO app_users (telegram_id, username, first_name, photo_url, last_seen_at) VALUES ($1,$2,$3,$4,NOW()) ON CONFLICT (telegram_id) DO UPDATE SET username=EXCLUDED.username, first_name=EXCLUDED.first_name, photo_url=EXCLUDED.photo_url, last_seen_at=NOW()',
      [String(user.id), user.username || null, user.first_name || '', user.photo_url || null]
    );
    const {text='',kind='note',media=null,youtubeId=null}=req.body||{};
    if (!String(text).trim() && !media && !youtubeId) return res.status(400).json({error:'Boş gönderi yayınlanamaz.'});
    if (!['note','image','video','audio','youtube'].includes(kind)) return res.status(400).json({error:'Geçersiz gönderi türü.'});
    if (media && (typeof media!=='string' || media.length>6*1024*1024 || !/^data:(image|video|audio)\//.test(media))) return res.status(413).json({error:'Medya dosyası geçersiz veya 5 MB sınırını aşıyor.'});
    if (kind==='youtube' && !/^[A-Za-z0-9_-]{6,20}$/.test(String(youtubeId||''))) return res.status(400).json({error:'YouTube bağlantısı geçersiz.'});
    const result=await pool.query(
      `INSERT INTO app_posts(author_id,text,kind,media,youtube_id) VALUES($1,$2,$3,$4,$5)
       RETURNING id::text, text, kind, media, youtube_id AS "youtubeId", 0 AS likes, '[]'::json AS comments, EXTRACT(EPOCH FROM created_at)*1000 AS created`,
      [String(user.id),String(text).trim(),kind,media,youtubeId]
    );
    return res.status(201).json({ok:true,post:{...result.rows[0],authorId:String(user.id),name:user.first_name||'Kullanıcı',handle:user.username?'@'+user.username:'@kullanici',photoUrl:user.photo_url||null}});
  } catch (error) {
    console.error('Post create error:',error);
    return res.status(401).json({error:error.message||'Gönderi yayınlanamadı.'});
  }
});

app.delete('/api/posts/:id', async (req,res) => {
  try {
    if (!pool) return res.status(503).json({error:'Gönderi veritabanı henüz bağlanmadı.'});
    const user=verifyInitData(req.body?.initData||req.get('x-telegram-init-data')||'');
    const result=await pool.query('DELETE FROM app_posts WHERE id=$1 AND author_id=$2 RETURNING id',[req.params.id,String(user.id)]);
    if(!result.rowCount)return res.status(404).json({error:'Gönderi bulunamadı veya sana ait değil.'});
    return res.json({ok:true});
  } catch(error) {
    console.error('Post delete error:',error);
    return res.status(401).json({error:error.message||'Gönderi silinemedi.'});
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
