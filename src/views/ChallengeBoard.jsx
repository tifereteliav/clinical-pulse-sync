import React, { useEffect, useMemo, useState } from 'react';
import { onSnapshot, addDoc, deleteDoc, updateDoc, doc, collection, serverTimestamp } from 'firebase/firestore';
import { QRCodeSVG } from 'qrcode.react';
import { db } from '../firebase';
import { BOARD } from '../config/board';
import '../quiz/quiz.css';
import '../quiz/board.css';

const MAX_TEXT = 300;
const MAX_NAME = 40;

const postsCol = () => collection(db, 'boards', BOARD.id, 'posts');
const postRef = (id) => doc(db, 'boards', BOARD.id, 'posts', id);

const load = (key, fallback) => {
  try { return localStorage.getItem(key) ?? fallback; } catch (e) { return fallback; }
};
const save = (key, value) => {
  try { localStorage.setItem(key, value); } catch (e) { /* ignore */ }
};

// מזהה אקראי של המכשיר – רק כדי שכל אחד יוכל למחוק את הפתקים של עצמו
function deviceId() {
  let id = load('boardDevice', '');
  if (!id) {
    id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    save('boardDevice', id);
  }
  return id;
}

// צבע קבוע לכל פתק, כדי שהצבעים לא יתחלפו כשמגיע פתק חדש
const tone = (id) => [...id].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % 4;

// הלוח החי: כל המסכים מאזינים לאותו אוסף ומתעדכנים מיד
function usePosts() {
  const [posts, setPosts] = useState(null);
  const [offline, setOffline] = useState(false);
  useEffect(() => onSnapshot(postsCol(), (snap) => {
    const list = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((p) => p.text && !p.hidden);
    list.sort((a, b) => (b.clientAt || 0) - (a.clientAt || 0));
    setPosts(list);
    setOffline(false);
  }, (e) => { console.error(e); setOffline(true); }), []);
  return { posts, offline };
}

function Note({ post, onClick, title, children }) {
  return (
    <div className={`qh-note bd-note qh-note-${tone(post.id)} ${onClick ? 'bd-note-click' : ''}`} onClick={onClick} title={title}>
      <span className="qh-note-text">{post.text}</span>
      <span className="bd-note-foot">
        <span className="qh-note-name">— {post.name || 'אנונימי'}</span>
        {children}
      </span>
    </div>
  );
}

// ===== דף הסטודנטים =====
export function BoardPlayer() {
  const { posts, offline } = usePosts();
  const me = useMemo(deviceId, []);
  const [mode, setMode] = useState(() => (load('boardMode', 'anon') === 'named' ? 'named' : 'anon'));
  const [name, setName] = useState(() => load('boardName', ''));
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [sentCount, setSentCount] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => { document.title = BOARD.title; }, []);

  const named = mode === 'named';
  const canSend = Boolean(text.trim()) && (!named || Boolean(name.trim())) && !sending;

  const chooseMode = (m) => { setMode(m); save('boardMode', m); };
  const changeName = (v) => { setName(v); save('boardName', v); };

  const submit = async (e) => {
    e.preventDefault();
    if (!canSend) return;
    setSending(true);
    setFailed(false);
    try {
      await addDoc(postsCol(), {
        text: text.trim().slice(0, MAX_TEXT),
        name: named ? name.trim().slice(0, MAX_NAME) : '',
        author: me,
        clientAt: Date.now(),
        at: serverTimestamp(),
        hidden: false
      });
      setText('');
      setSentCount((n) => n + 1);
    } catch (err) {
      console.error(err);
      setFailed(true);
    } finally {
      setSending(false);
    }
  };

  const remove = async (post) => {
    if (!window.confirm('למחוק את הפתק הזה מהלוח?')) return;
    try { await deleteDoc(postRef(post.id)); } catch (err) { console.error(err); }
  };

  return (
    <div className="bd-shell" dir="rtl">
      <header className="bd-top">
        <img src="/logo.png" alt="" />
        <div>
          <div className="bd-top-title">{BOARD.title}</div>
          <div className="bd-top-sub">{BOARD.subtitle}</div>
        </div>
      </header>

      <div className="bd-col">
        <div className="bd-q">
          <h1>{BOARD.question}</h1>
          <p>{BOARD.detail}</p>
        </div>

        <form className="bd-form" onSubmit={submit}>
          <div className="bd-seg" role="group" aria-label="איך לחתום על הפתק">
            <button type="button" aria-pressed={!named} onClick={() => chooseMode('anon')}>🙈 אנונימי</button>
            <button type="button" aria-pressed={named} onClick={() => chooseMode('named')}>🙋 עם השם שלי</button>
          </div>
          {named && (
            <input
              type="text"
              value={name}
              maxLength={MAX_NAME}
              onChange={(e) => changeName(e.target.value)}
              placeholder="השם שלך"
              aria-label="השם שלך"
              autoComplete="name"
            />
          )}
          <textarea
            rows={4}
            value={text}
            maxLength={MAX_TEXT}
            onChange={(e) => { setText(e.target.value); if (sentCount) setSentCount(0); }}
            placeholder={BOARD.placeholder}
            aria-label="האתגר או השינוי שלך"
          />
          <div className="bd-meta">
            <span>בלי פרטים מזהים של מטופלים או של עמיתים 🙂</span>
            <span>{text.length}/{MAX_TEXT}</span>
          </div>
          <button type="submit" className="bd-cta" disabled={!canSend}>
            {sending ? 'שולחים…' : 'שליחה ללוח 🚀'}
          </button>
          {sentCount > 0 && <div className="bd-ok">הפתק על הלוח ✅ יש עוד אתגר? אפשר להוסיף כמה שרוצים.</div>}
          {failed && <div className="bd-err">השליחה לא הצליחה. בדקו את החיבור לאינטרנט ונסו שוב.</div>}
        </form>
      </div>

      <div className="bd-wallhead">
        <h2>מה כבר על הלוח</h2>
        {posts && <span className="bd-count">{posts.length}</span>}
        <span className="bd-live"><i />{offline ? 'אין חיבור כרגע' : 'מתעדכן בזמן אמת'}</span>
      </div>
      <div className="bd-wall">
        {posts === null && !offline && <div className="qp-spinner" />}
        {posts && posts.length === 0 && <p className="bd-empty">עוד אין פתקים. הראשון יהיה שלך ✍️</p>}
        {posts && posts.map((p) => (
          <Note key={p.id} post={p}>
            {p.author === me && <button type="button" className="bd-del" onClick={() => remove(p)}>הפתק שלי · מחיקה</button>}
          </Note>
        ))}
      </div>
    </div>
  );
}

// ===== המסך הגדול להקרנה בכיתה =====
export function BoardScreen() {
  const { posts, offline } = usePosts();
  const [copied, setCopied] = useState(false);
  const list = posts || [];
  const joinUrl = `${window.location.origin}/board`;
  const joinLabel = `${window.location.host}/board`;

  useEffect(() => { document.title = `${BOARD.title} · מסך`; }, []);

  const hide = async (post) => {
    if (!window.confirm('להסתיר את הפתק הזה מהלוח?')) return;
    try { await updateDoc(postRef(post.id), { hidden: true }); } catch (err) { console.error(err); }
  };

  const copyAll = async () => {
    const lines = [...list].reverse().map((p, i) => `${i + 1}. ${p.text} (${p.name || 'אנונימי'})`);
    try {
      await navigator.clipboard.writeText(`${BOARD.question}\n\n${lines.join('\n')}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch (err) {
      console.error(err);
      alert('ההעתקה לא הצליחה.');
    }
  };

  const fullscreen = () => {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.();
    else document.exitFullscreen?.();
  };

  const density = list.length > 40 ? 'qh-wall-xdense' : list.length > 16 ? 'qh-wall-dense' : '';

  return (
    <div className="qh-shell bd-screen" dir="rtl">
      <header className="qh-top">
        <div className="qh-brand">
          <img src="/logo.png" alt="" />
          <div>
            <div className="qh-title">{BOARD.title}</div>
            <div className="qh-sub">{BOARD.subtitle}</div>
          </div>
        </div>
        <div className="qh-tools">
          <button onClick={copyAll} disabled={list.length === 0} title="העתקת כל הפתקים כטקסט">{copied ? '✅ הועתק' : '📋 העתקת הכול'}</button>
          <button onClick={fullscreen} title="מסך מלא">⛶</button>
        </div>
      </header>
      <main className="qh-main">
        <div className="bd-head">
          <div className="qh-question bd-question">
            <h1>{BOARD.question}</h1>
            <p>{BOARD.detail}</p>
          </div>
          <div className="qh-stat"><b>{list.length}</b><span>פתקים</span></div>
          <div className="bd-qr">
            <span>סורקים וכותבים</span>
            <QRCodeSVG value={joinUrl} size={150} bgColor="#ffffff" fgColor="#1F2654" level="M" />
            <span className="bd-url">{joinLabel}</span>
          </div>
        </div>
        <div className={`bd-screen-wall ${density}`}>
          {list.length === 0 && (
            <div className="qh-wall-empty">{offline ? 'אין חיבור כרגע…' : 'מחכים לפתק הראשון… ✍️'}</div>
          )}
          {list.map((p) => (
            <Note key={p.id} post={p} onClick={() => hide(p)} title="לחיצה להסתרה" />
          ))}
        </div>
      </main>
    </div>
  );
}
