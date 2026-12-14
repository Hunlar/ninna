# Eltiler Media Müzik — Telegram Mini App

React + Vite arayüzü ve Express sunucusundan oluşan başlangıç projesi.

## Yerel geliştirme
- `npm install`
- `npm run dev`

## Heroku
- Node.js buildpack kullanılır.
- Build komutu `npm run build`, başlatma komutu `npm start`.
- `TELEGRAM_BOT_TOKEN` değerini Heroku Config Vars bölümünde gizli değişken olarak tanımlayın.
- Mini App için HTTPS adresini BotFather üzerinden yapılandırın.

## Güvenlik
Telegram `initData` verisi sunucu tarafında HMAC ile doğrulanır. Bot token'ını istemciye veya Git deposuna koymayın.

## Durum
Bu ilk arayüz prototipidir. Gönderiler şimdilik tarayıcı belleğinde demo olarak tutulur; kalıcı veritabanı, medya yükleme, takip, yorum ve mesajlaşma sonraki aşamalarda eklenecektir.