import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';

const app = express();
const port = process.env.PORT || 3000;
const root = path.dirname(fileURLToPath(import.meta.url));
app.use(express.json());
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

app.post('/api/auth/telegram', (req,res) => {
  try {
    const initData = req.body?.initData;
    if (!initData) return res.status(401).json({error:'Telegram verisi gerekli.'});
    const user = verifyInitData(initData);
    return res.json({ok:true,user:{id:user.id,first_name:user.first_name,username:user.username || null}});
  } catch (error) { return res.status(401).json({error:error.message}); }
});
app.get('/api/health', (_req,res) => res.json({ok:true,app:'Eltiler Media Müzik'}));
app.get('*', (_req,res) => res.sendFile(path.join(root,'dist','index.html')));
app.listen(port, () => console.log(`Eltiler Media Müzik listening on ${port}`));
