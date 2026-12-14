import { useState } from 'react';
const starterPosts = [
 {id:1,name:'Lara',user:'@larawave',time:'12 dk',text:'Bugün kendime küçük bir mola verdim. Bazen yavaşlamak da ilerlemektir. ✨',likes:128,comments:18,visual:'🌆'},
 {id:2,name:'Mert',user:'@mert.jpg',time:'1 sa',text:'Hafta sonu rotası belli: keşfet, üret, paylaş. 📍',likes:86,comments:9,visual:'🏞️'},
 {id:3,name:'Ada',user:'@adadraws',time:'3 sa',text:'Yeni çizim serimden ilk kare. Devamı yakında!',likes:241,comments:32,visual:'🎨'}
];
export default function App(){
 const tg=window.Telegram?.WebApp; const telegramUser=tg?.initDataUnsafe?.user;
 const [tab,setTab]=useState('Akış'); const [posts,setPosts]=useState(starterPosts); const [draft,setDraft]=useState(''); const [liked,setLiked]=useState([]);
 const name=telegramUser?.first_name || 'Misafir'; const initial=name.slice(0,1).toUpperCase();
 function publish(){const text=draft.trim();if(!text)return;setPosts([{id:Date.now(),name,user:'@sen',time:'şimdi',text,likes:0,comments:0,visual:'✦'},...posts]);setDraft('');setTab('Akış');}
 return <div className="app"><header><div><small>KENDİ DÜNYANI PAYLAŞ</small><div className="logo">Eltiler <span>Media Müzik</span></div></div><button className="bell" onClick={()=>setTab('Bildirimler')}>♧</button></header>
 {tab==='Akış'?<><section className="welcome"><div><small>Tekrar hoş geldin,</small><h1>{name} 👋</h1></div><div className="avatar">{initial}</div></section>
 <h2>Hikâyeler <em>Hepsini gör</em></h2><div className="stories">{['＋','L','M','A','C'].map((v,i)=><button key={i} onClick={()=>setTab('Hikâyeler')}><span className="ring">{v}</span><small>{['Hikâyen','Lara','Mert','Ada','Can'][i]}</small></button>)}</div>
 <div className="composer"><div className="avatar">{initial}</div><input value={draft} onChange={e=>setDraft(e.target.value)} placeholder="Aklından neler geçiyor?"/><button onClick={publish} disabled={!draft.trim()}>Paylaş</button></div><h2 className="feed-title">Senin akışın <em>✦ Sana özel</em></h2>
 {posts.map(p=><article className="post" key={p.id}><div className="post-head"><div className="avatar">{p.name.slice(0,1)}</div><div className="identity"><b>{p.name}</b><small>{p.user} · {p.time}</small></div><span>•••</span></div><p>{p.text}</p><div className="visual">{p.visual}<small>ELTILER MEDIA MÜZİK</small></div><div className="actions"><button className={liked.includes(p.id)?'liked':''} onClick={()=>setLiked(old=>old.includes(p.id)?old.filter(x=>x!==p.id):[...old,p.id])}>♡ {p.likes+(liked.includes(p.id)?1:0)}</button><button onClick={()=>setTab('Mesajlar')}>♡ {p.comments}</button><button>↗ Paylaş</button></div></article>)}</>:<section className="empty"><div className="symbol">{tab==='Keşfet'?'⌕':tab==='Profil'?'◯':tab==='Paylaş'?'＋':'✉'}</div><h1>{tab}</h1>{tab==='Paylaş'?<><textarea value={draft} onChange={e=>setDraft(e.target.value)} placeholder="Aklından neler geçiyor?"/><button className="primary" onClick={publish}>Gönderiyi yayınla</button></>:<p>Bu bölüm sonraki geliştirme aşamasında tamamlanacak.</p>}</section>}
 <nav>{[['Akış','⌂'],['Keşfet','⌕'],['Paylaş','＋'],['Mesajlar','✉'],['Profil','◯']].map(([label,icon])=><button key={label} className={tab===label?'active':''} onClick={()=>setTab(label)}><span>{icon}</span><small>{label}</small></button>)}</nav></div>;
}