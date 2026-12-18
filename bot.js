// MXT7 Telegram bot - GitHub Actions এ চলে (Cloudflare লাগে না)
// Secrets (GitHub): BOT_TOKEN, GEMINI_API_KEY (ঐচ্ছিক), PANEL_PASSWORD (ঐচ্ছিক)
import fs from "node:fs";

const TOKEN = process.env.BOT_TOKEN;
const OWNER_ID = String(process.env.OWNER_ID || "7461417815");
const CHAT_IDS = (process.env.CHAT_IDS || "-1002980563614").split(",").map((s) => s.trim()).filter(Boolean);
const PASSWORD = process.env.PANEL_PASSWORD || "MXT7";
const RUN_SECONDS = Number(process.env.RUN_SECONDS || 270);
const STATE_FILE = "state.json";

const CHANNELS = [
  { id: "@Developer_7t", name: "Developer Community", link: "https://t.me/Developer_7t" },
  { id: "@TK_CLUB_HTR", name: "MXT7 Community", link: "https://t.me/TK_CLUB_HTR" },
  { id: "-1003914079125", name: "MXT7 VIP", link: "https://t.me/+Tw5QT1qGoFs5MWE1" },
];
const WELCOME = (n) => `🎉 স্বাগতম <b>${n}</b>!\nগ্রুপে যোগ দেওয়ার জন্য ধন্যবাদ।`;
const FALLBACK = "🤖 ধন্যবাদ মেসেজ দেওয়ার জন্য! অ্যাডমিন সময় পেলে উত্তর দেবেন।";
const HELP = `🛠 <b>অ্যাডমিন প্যানেল</b>
/add 20:00 লেখা : প্রতিদিন ওই সময়ে পোস্ট (বাংলাদেশ সময়)
/list : নির্ধারিত পোস্টের তালিকা
/del 2 : ২ নম্বর পোস্ট মুছুন
/now লেখা : এখনই পোস্ট
/poll প্রশ্ন | অপশন১ | অপশন২ : পোল
/quiz প্রশ্ন | সঠিক উত্তর | ভুল১ | ভুল২ : কুইজ
/stats : মেম্বার সংখ্যা
/stickeroff : স্টিকার বন্ধ
/logout : বের হন
একটা স্টিকার পাঠালে সেটা ওয়েলকাম ও নির্ধারিত পোস্টের সাথে যাবে।
⏱ বট প্রতি ৫ মিনিটে নতুন করে চালু হয়, তাই উত্তর কয়েক সেকেন্ড দেরিতে আসতে পারে।`;

if (!TOKEN) { console.error("BOT_TOKEN সেট করা নেই"); process.exit(1); }

let state = { offset: 0, schedules: [], sticker: null, session: 0 };
try { state = { ...state, ...JSON.parse(fs.readFileSync(STATE_FILE, "utf8")) }; } catch {}
const saveState = () => fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

async function tg(method, body = {}) {
  try {
    const res = await fetch(`https://api.telegram.org/bot${TOKEN}/${method}`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!data.ok) console.log(method, data.description);
    return data;
  } catch (e) { console.log(method, e.message); return { ok: false }; }
}
const say = (chat_id, text, extra = {}) => tg("sendMessage", { chat_id, text, parse_mode: "HTML", ...extra });

async function postAll(text) {
  for (const chat_id of CHAT_IDS) {
    await tg("sendMessage", { chat_id, text });
    if (state.sticker) await tg("sendSticker", { chat_id, sticker: state.sticker });
  }
}
const required = CHANNELS.filter((c) => c.link);
const joinButtons = () => required.map((c) => [{ text: `📢 ${c.name}`, url: c.link }]);
async function hasJoined(userId) {
  for (const c of required) {
    const r = await tg("getChatMember", { chat_id: c.id, user_id: userId });
    if (!r.ok || ["left", "kicked"].includes(r.result.status)) return false;
  }
  return true;
}

async function askAI(question) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return FALLBACK;
  try {
    const res = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-4-hydrogen:generateContent", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: "তুমি একটি টেলিগ্রাম বটের AI সহকারী। প্রশ্নকারীর ভাষায় ছোট ও ভদ্র উত্তর দাও। মানুষ বলে দাবি করবে না। কোনো ট্রেডিং বা গেমের সিগন্যাল, বিনিয়োগ পরামর্শ বা লাভের নিশ্চয়তা দেবে না।" }] },
        contents: [{ role: "user", parts: [{ text: question.slice(0, 2000) }] }],
      }),
    });
    const data = await res.json();
    const a = data.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("").trim();
    return a ? a.slice(0, 4000) : FALLBACK;
  } catch { return FALLBACK; }
}

const TIME_RE = /^([01]?\d|2[0-3]):([0-5]\d)$/;
const pad = (t) => t.replace(/^(\d):/, "0$1:");

async function admin(msg) {
  const chat = msg.chat.id;
  const text = (msg.text || "").trim();
  const [cmd, ...parts] = text.split(/\s+/);
  const rest = text.slice(cmd.length).trim();

  if (cmd === "/login") {
    if (rest !== PASSWORD) return say(chat, "❌ ভুল পাসওয়ার্ড");
    state.session = Date.now() + 3600_000;
    return say(chat, "✅ লগইন হয়েছে (১ ঘণ্টা)\n\n" + HELP);
  }
  if (Date.now() > state.session) return say(chat, "🔒 আগে লিখুন: /login পাসওয়ার্ড");

  if (msg.sticker) { state.sticker = msg.sticker.file_id; return say(chat, "✅ স্টিকার সেভ হয়েছে"); }
  switch (cmd) {
    case "/help": case "/start": case "/menu": return say(chat, HELP);
    case "/logout": state.session = 0; return say(chat, "👋 লগআউট");
    case "/stickeroff": state.sticker = null; return say(chat, "স্টিকার বন্ধ করা হয়েছে");
    case "/add": {
      const time = parts[0];
      const body = rest.slice((time || "").length).trim();
      if (!time || !TIME_RE.test(time) || !body) return say(chat, "ব্যবহার: /add 20:00 আপনার লেখা");
      state.schedules.push({ time: pad(time), text: body, last: "" });
      return say(chat, `✅ যোগ হয়েছে: প্রতিদিন ${pad(time)}-এ`);
    }
    case "/list":
      if (!state.schedules.length) return say(chat, "কোনো নির্ধারিত পোস্ট নেই");
      return say(chat, state.schedules.map((x, i) => `${i + 1}. ${x.time} — ${esc(x.text.slice(0, 60))}`).join("\n"));
    case "/del": {
      const n = parseInt(parts[0], 10) - 1;
      if (!(n >= 0 && n < state.schedules.length)) return say(chat, "ব্যবহার: /del 2");
      state.schedules.splice(n, 1);
      return say(chat, "🗑 মুছে ফেলা হয়েছে");
    }
    case "/now":
      if (!rest) return say(chat, "ব্যবহার: /now আপনার লেখা");
      await postAll(rest);
      return say(chat, "✅ পাঠানো হয়েছে");
    case "/poll": case "/quiz": {
      const p = rest.split("|").map((s) => s.trim()).filter(Boolean);
      if (p.length < 3) return say(chat, cmd === "/poll" ? "ব্যবহার: /poll প্রশ্ন | অপশন১ | অপশন২" : "ব্যবহার: /quiz প্রশ্ন | সঠিক উত্তর | ভুল১ | ভুল২");
      for (const chat_id of CHAT_IDS) {
        await tg("sendPoll", cmd === "/poll"
          ? { chat_id, question: p[0], options: p.slice(1) }
          : { chat_id, question: p[0], options: p.slice(1), type: "quiz", correct_option_id: 0 });
      }
      return say(chat, "✅ পাঠানো হয়েছে");
    }
    case "/stats": {
      const lines = [];
      for (const c of CHANNELS) {
        const r = await tg("getChatMemberCount", { chat_id: c.id });
        lines.push(`${c.name}: ${r.ok ? r.result : "?"}`);
      }
      return say(chat, "👥 " + lines.join("\n"));
    }
    default: return say(chat, "বুঝিনি। /help লিখুন");
  }
}

async function handleUpdate(update) {
  const q = update.callback_query;
  if (q?.data === "verify") {
    const ok = await hasJoined(q.from.id);
    await tg("answerCallbackQuery", { callback_query_id: q.id, text: ok ? "ভেরিফাই হয়েছে ✅" : "আগে সবগুলো চ্যানেলে জয়েন করুন", show_alert: !ok });
    if (ok) await say(q.from.id, "🎉 ভেরিফাই সম্পন্ন! এখানে যা খুশি লিখুন।", { reply_markup: { inline_keyboard: joinButtons() } });
    return;
  }
  const msg = update.message;
  if (!msg) return;
  const isPrivate = msg.chat.type === "private";
  const isOwner = isPrivate && String(msg.from?.id) === OWNER_ID;

  if (isOwner && (msg.text?.startsWith("/") || msg.sticker)) return void (await admin(msg));
  if (msg.text && msg.text.split("@")[0] === "/id") return void (await say(msg.chat.id, String(msg.chat.id)));

  if (isPrivate && !isOwner) {
    if (!(await hasJoined(msg.from.id))) {
      return void (await say(msg.chat.id, "👋 স্বাগতম! বট ব্যবহার করতে নিচের চ্যানেলগুলোতে জয়েন করুন, তারপর ভেরিফাই চাপুন।", {
        reply_markup: { inline_keyboard: [...joinButtons(), [{ text: "✅ ভেরিফাই", callback_data: "verify" }]] },
      }));
    }
    if (msg.text?.startsWith("/start")) return void (await say(msg.chat.id, "✅ আপনি ভেরিফাইড। এখানে যা খুশি লিখুন।"));
  }

  const mentioned = msg.text?.toLowerCase().includes("@mxt7_bot") || msg.reply_to_message?.from?.username === "Mxt7_bot";
  if (msg.text && (isPrivate || (CHAT_IDS.includes(String(msg.chat.id)) && mentioned))) {
    return void (await tg("sendMessage", { chat_id: msg.chat.id, text: await askAI(msg.text), reply_parameters: { message_id: msg.message_id } }));
  }
  if (msg.new_chat_members && CHAT_IDS.includes(String(msg.chat.id))) {
    for (const u of msg.new_chat_members) {
      if (u.is_bot) continue;
      await say(msg.chat.id, WELCOME(esc(u.first_name)));
      if (state.sticker) await tg("sendSticker", { chat_id: msg.chat.id, sticker: state.sticker });
    }
  }
}

// নির্ধারিত সময় পার হলে (৯০ মিনিটের মধ্যে) দিনে একবার পাঠায়
async function runSchedules() {
  const d = new Date(Date.now() + 6 * 3600_000);
  const today = d.toISOString().slice(0, 10);
  const nowMin = d.getUTCHours() * 60 + d.getUTCMinutes();
  for (const item of state.schedules) {
    const [h, m] = item.time.split(":").map(Number);
    const diff = nowMin - (h * 60 + m);
    if (item.last !== today && diff >= 0 && diff <= 90) {
      item.last = today;
      saveState();
      await postAll(item.text);
    }
  }
}

async function main() {
  await tg("deleteWebhook", { drop_pending_updates: false });
  const end = Date.now() + RUN_SECONDS * 1000;
  while (Date.now() < end) {
    await runSchedules();
    const wait = Math.max(0, Math.min(20, Math.floor((end - Date.now()) / 1000) - 2));
    const r = await tg("getUpdates", { offset: state.offset, timeout: wait, allowed_updates: ["message", "callback_query"] });
    for (const u of r.result || []) {
      state.offset = u.update_id + 1;
      try { await handleUpdate(u); } catch (e) { console.log("error", e.message); }
      saveState();
    }
    if (!r.ok) await new Promise((res) => setTimeout(res, 3000));
  }
  saveState();
}
main();
