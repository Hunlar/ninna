import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './style.css';
const tg = window.Telegram?.WebApp;
tg?.ready(); tg?.expand(); tg?.setHeaderColor?.('#09090b'); tg?.setBackgroundColor?.('#09090b');
createRoot(document.getElementById('root')).render(<App />);