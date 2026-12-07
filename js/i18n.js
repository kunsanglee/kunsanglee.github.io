// 한국어와 영어. 한국어는 index.html 에 적힌 글 그대로이고, 영어는 영어판 블로그 글의 문장을 따른다.

/** 영어판 글. 키는 index.html 의 data-t 값 */
export const EN = {
  'doc.title': 'The model judges meaning; the code decides whether to execute — An in-house AI agent, and how I designed and ran it',
  'doc.desc': 'The model judges what people mean; the code decides what may be executed.',

  /* 장 이름 */
  'ch.cover': 'Start',
  'ch.wait': 'Waiting for the one person who knew',
  'ch.count': 'How much it was used over three months',
  'ch.swap': '“Do this,” not just “check this”',
  'ch.mostly': '“Most of the time” and “always”',
  'ch.rule': 'The model judges meaning; the code decides whether to execute',
  'ch.gate': 'The policy function',
  'ch.doors': 'The range of work that can be handed over',
  'ch.agent': 'The structure holds up even when a coding agent changes it',
  'ch.memory': 'Finding past conversations by meaning',
  'ch.first': 'Replying first to messages that weren’t addressed to the agent',
  'ch.coda': 'Wrapping up',

  /* 단위 */
  'u.thr': 'threads',
  'u.msg': 'messages',
  'u.sec': 's',
  'u.about': 'about',
  'u.hours': 'hours',

  /* 표지 */
  'cv.t1': 'The model judges meaning;',
  'cv.t2': 'the code decides whether to execute',
  'cv.k': 'Kunsang Lee · Backend developer',
  'cv.l': 'An in-house AI agent, and how I designed and ran it',
  'cv.hint': 'Scroll · Click · Space',
  'cv.hintTouch': 'Tap · Swipe',

  /* 기다림 */
  'w.3b': 'At 1:30 a.m. on a Sunday in mid-August, a request to check production data came in on Slack, and our in-house AI agent posted its first answer in under a minute.',
  'w.1': 'I was a backend developer at my company, and one of the people who used to get the “can you check this?” questions from other teams.',
  'w.2a': 'Those questions only got an answer when the person who knew it was there.',
  'w.2b': 'If that person was in a meeting, away from their desk, or off work and asleep, the person asking had to wait.',
  'w.4a': 'So I built an agent that answers those questions in Slack, put it in our code-question channel, and watched it for 15 weeks.',
  'w.4k': 'answered by the agent',

  /* 세어 보기 */
  'c.1k': 'I counted how much it was used over three months',
  'c.1l': 'For the 15 weeks from mid-June to late September, I counted the threads the agent answered in our code-question channel myself, directly in Slack.',
  'c.2l': 'In that time it answered 235 threads, 216 of them asked by 11 colleagues.',
  'c.2p': 'Of the 216 threads from the 11 colleagues, 58% came from product planning and other non-developer roles.',
  'c.3l': 'Of the 235 threads, 78 asked about another team’s code, and the questions fell into three broad types.',
  'c.3a': 'Questions checking actual figures in production data',
  'c.3b': 'Questions about how policies such as account deletion or blocking are reflected in the data',
  'c.3c': 'Questions about which API a given screen calls, and under what conditions',
  'c.3p': 'The “checks across team boundaries” I had hoped for were picked up by product planning earlier, and more heavily, than by developers.',
  'c.4l': 'Across all 235, the median time to first answer was 96 seconds, and questions posted outside working hours were also answered in a median of 99 seconds.',
  'c.4p': 'Answers came with the file paths they were based on.',
  'c.r96': 'all 235',
  'c.r99': 'after hours',
  'c.5p': 'I assumed a developer answered all 226 threads left after excluding 9 “Other” threads (commands and small talk) the moment they came in, and put the time per thread at about 10 minutes: 5 to handle it and 5 to get back to work. 226 threads times 10 minutes is about 38 hours, or about 5 working days.',
  'c.5n': 'This number is an estimate built on assumptions, not a measurement.',
  'c.6p': 'A person followed up in 46% of threads, but that includes clarifying questions and corrections as well as further questions. There was no separate mechanism for measuring whether answers were right.',

  /* 뒤바뀐 역할 */
  's.1k': '“Do this,” not just “check this”',
  's.1l': 'The original agent only answered what it was asked. Watching the team use it, I came to think that if the agent were a real teammate in Slack, there would be more to ask of it than checks.',
  's.1p': 'If you’d asked a colleague “Which API does this screen call?”, you might follow up with “Then could you make a ticket for this?” After “Why is this value like this?”, you could hand over “Fix it and open a PR.”',
  's.2l': 'But as I added these features one by one, more and more code went into tracking how far a conversation had got.',
  's.2p': 'Each task had stages in the database such as “awaiting approval → in progress → done,” and code defined what could be said at each stage.',
  's.3p': 'Approval was accepted only when the user sent the exact phrase “approve &lt;code&gt;” that the agent had given them; for anything else, the model picked between cancel and revise and wrote that down, and the code read that line and moved the stage.',
  's.3l': 'Every time a flow was added, such as creating tickets from a planning draft, code work, or account linking, the stages and branches in the code grew with it.',
  's.4h': 'Looking back, the roles had been reversed.',
  's.4a': 'Understanding what people mean is what the model does best, and the code was doing that job.',
  's.4b': 'Meanwhile, limits that absolutely had to hold were only written down as prompt instructions.',
  's.st1': 'awaiting <br class="nw">approval',
  's.st2': 'in progress',
  's.st3': 'done',

  /* 대부분과 반드시 */
  'm.1': 'The model follows instructions most of the time,',
  'm.2': 'but “most of the time” is no guarantee of “always.”',

  /* 원칙 */
  'r.1': 'So I changed the principle.',
  'r.2': 'The model judges<br>what people mean;<br><span class="red">the code decides</span> what may be executed.',
  'r.3l': 'The code doesn’t try to work out whether what a person wrote is an approval. It keeps only facts such as who posted where and when, and whether the agent posted a given message.',
  'r.3p': 'Whether a tool may run is decided from those facts alone.',
  'r.4p': 'I attached one Claude Agent SDK session to each Slack thread (the SDK is Anthropic’s library for running Claude Code inside your own program; a session keeps the earlier conversation). The code does three things.',
  'r.4a': 'When a session starts, it decides which tools to give it.',
  'r.4b': 'Every time the model calls a tool, it decides whether to allow it.',
  'r.4c': 'From what comes back, it records the session ID and usage.',

  /* 정책 함수 */
  'g.1p': 'When the model calls a tool, a policy function checks the call just before it actually runs.',
  'g.1h': 'What people said is not passed to the policy function.',
  'g.ck': 'Write tools, such as creating a ticket or commenting on a PR, run only when all three conditions are met',
  'g.c1': 'The agent has posted a draft in this thread.',
  'g.c2': 'A person has approved that draft in a reply.',
  'g.c3': 'No execution record shows the same request was already handled.',
  'g.2q': '“Then could you make a ticket for this?”',
  'g.3p': 'If the model tries to create a ticket straight away on the first message of a new thread, the policy function blocks it at condition 1 and returns the reason to the model.',
  'g.4p': 'The model then posts a draft in the thread, and runs the tool once a person approves it in a reply.',
  'g.5a': 'The model decides what to post as a draft and whether a reply is an approval.',
  'g.5go': 'If the reply is “Looks good, go ahead,” the model calls the tool;',
  'g.5ed': 'if it’s “Just change the title,” it revises the draft and posts it again;',
  'g.5no': 'if it’s “No,” it doesn’t call the tool.',
  'g.rgo': '“Looks good, go ahead”',
  'g.red': '“Just change the title”',
  'g.rno': '“No”',
  'g.6a': 'The code doesn’t look at what the messages say. It checks only whether the agent has posted in this thread and whether there is a reply from a person after that last message.',
  'g.6b': 'This way, even if the model tries to execute on its own without a reply, it is blocked.',
  'g.7p': 'The code writes one execution record for every action that affected an external system, and checks those records so that a restart or retry doesn’t create the same ticket twice.',
  'g.8l': 'Because it doesn’t look at the conversation’s content, the same sequence of events always produces the same result, and it can be tested without a real Slack or database.',
  'g.led': 'execution <br class="nw">record',

  /* 맡길 수 있는 일의 범위 */
  'd.1l': 'Because what may be executed is written down as code in the policy function, work that used to need a person to carry it out (creating tickets, changing code, querying the production database, responding to errors) could be handed to the agent too.',
  'd.2k': 'Production database queries',
  'd.2i': 'In consultation with the infrastructure team, the database account the agent uses was set up so that it can’t query personal-information columns at all, and on top of that I allowed production queries.',
  'd.2l': 'For the production database, the code looks not at meaning but at the query’s estimated cost.',
  'd.2a': 'Write requests are denied by the policy function on the spot.',
  'd.2b': 'For reads, the cost is measured from the query plan before execution, and a light query runs right away.',
  'd.2c': 'A heavy one runs only if, after the agent’s last message, a person has written something or added a 👍.',
  'd.2d': 'A query whose cost couldn’t be measured is denied, because there’s no basis for treating it as light.',
  'd.3k': 'Code changes',
  'd.3l': 'Code changes are split between an implementation session and a review session.',
  'd.3p': 'A fresh review session, which knows nothing about how the implementation went, reads only the instructions and the diff and writes down problems. The review session is separate so that the side that made the change isn’t the one grading its own work, and it gets no file-editing tools (Edit, Write), only reading, search, and shell.',
  'd.4k': 'Sandbox',
  'd.4l': 'Even when the model runs builds and tests in the shell, the only two places it can write files are the working folder and the build cache folder.',
  'd.4p': 'Network traffic goes only to addresses on an allowlist, and the allowlist is empty by default. With the operating system restricting file and network scope regardless of what the command is, the model can’t change files outside the working folder or send company information off the machine, even if it makes a mistake or follows a bad instruction.',
  'd.5k': 'Push and merge',
  'd.5l': 'Merges happen only when a person asks, and only when a person, not the agent, has approved.',
  'd.5p': 'Pushes go only to agent-only branches and the deploy branch, and PRs are opened only from agent-only branches.',
  'd.6k': 'Error alerts',
  'd.6l': 'When Sentry, an error-tracking service, posts an error from the development, staging, or production servers to a channel, the agent analyzes the cause and replies in that alert’s thread without anyone mentioning it.',
  'd.6a': 'In designated backend repositories, it skips conditions 1 and 2 of the three above and goes on to fix the problem without waiting for a person’s answer.',
  'd.6b': 'If the repository-list setting is emptied, nothing is fixed in any repository without a person’s answer, so if something goes wrong, automatic fixes can be stopped with one setting.',
  'd.6n': 'Over the 15 weeks from mid-June to late September there were 284 alerts (277 distinct errors), and half of the analyses were posted in the thread within two minutes of the alert.',
  'd.7k': 'Production',
  'd.7l': 'The deploy tool only accepts the development and staging servers as targets in the first place, so nothing reaches production; the fix gets there in the next regular release or in a hotfix a person decides on.',
  'd.q1': 'write',
  'd.q2': 'light',
  'd.q3': 'heavy',
  'd.q4': 'cost not <br class="nw">measured',
  'd.impl': 'implementation',
  'd.rev': 'review',
  'd.sb1': 'working <br class="nw">folder',
  'd.sb2': 'build cache <br class="nw">folder',
  'd.cfg': 'repository list',
  'd.dv1': 'development',
  'd.dv2': 'staging',
  'd.dv3': 'production',

  /* 코딩 에이전트 */
  'a.1k': 'The structure holds up even when a coding agent changes it',
  'a.1l': 'Most of the agent repository’s code was also written by directing a coding agent. Of 149 commits excluding merge commits, 143 (as of early October) list Claude as a co-author.',
  'a.1p': 'So I had to care as much about what the coding agent editing the agent repository could change as about what the model running inside the agent could do.',
  'a.2p': 'Coding agents usually work like this.',
  'a.2a': 'They copy code nearby that already works.',
  'a.2b': 'They add code to an existing file rather than creating a new one.',
  'a.2c': 'They pick the fastest way to get the build to pass.',
  'a.2d': 'They leave code in place, rather than delete it, when they don’t know where it’s used.',
  'a.2e': 'They build what was requested even when it conflicts with rules the system must keep.',
  'a.2n': 'These five come from the “Agent-friendly architecture” document of the Dune project, which Lauren Tan of Cursor introduced in a video.',
  'a.3l': 'Telling a coding agent to be careful doesn’t change these habits much, so I structured the code so that the result is right even when a coding agent works this way.',
  'a.3p': 'Rules aren’t left as documentation only; I turned them into tests that fail when a rule is broken. If a module is imported against the set direction, or an HTTP client is used outside the folders that connect external services, a test fails. Each tool’s name and kind are listed in an allowlist in a single file. A tool that isn’t on the allowlist doesn’t compile, so a coding agent can’t add a tool on the side that skips the policy check.',
  'a.4h': 'The rules have no exceptions.',
  'a.4p': 'At first the rule “code that connects to the outside, such as timers, is created only in the startup file” had an exception list, with counts, for code that seemed to have to live elsewhere. But the tests only checked the counts, so deleting one allowed timer and adding a new one passed, because the count was the same.',
  'a.4l': 'After seeing this, I removed every exception.',
  'a.4m': 'I made the startup file pass timers in, and made merely writing the name setTimeout outside it fail a test.',

  /* 지난 대화를 뜻으로 찾기 */
  'me.1k': 'Finding past conversations by meaning',
  'me.1l': 'With one session per thread in place, one problem remained: a thread session can’t know what was said outside its thread.',
  'me.1p': '“That deploy from earlier” is usually outside the thread.',
  'me.2l': 'The code stores every message in the channels the agent listens to in the database, including those that weren’t addressed to the agent.',
  'me.2p': 'An embedding vector is a message’s meaning turned into a list of numbers.',
  'me.3p': 'Storing and retrieving run separately. The storing side doesn’t call Claude (it calls only the embedding model), and it skips messages under 10 characters, like “yep,” because they end up vaguely close to any query.',
  'me.3k': 'embedded over 30 days across the 8 channels the agent listened to',
  'me.3l': 'Search that only matches the same text can’t connect “timeout” with “I’m not getting a response,” so I chose embeddings, which search by meaning.',
  'me.a': '“timeout”',
  'me.b': '“I’m not getting a response”',
  'me.4k': 'On the retrieving side, the model decides',
  'me.4q': '“What did we decide about the release cadence last month?”',
  'me.4p': 'The model judges that this question can’t be answered from the current thread alone and chooses the search terms itself. Here that would be something like “release cadence decision,” and the model calls the past-conversation search tool with it.',
  'me.q': '“release cadence decision”',
  'me.5p': 'pgvector (a PostgreSQL extension for vector search) measures the distance between the stored messages’ vectors and the query vector and returns 20 messages, closest first, that is, most similar in meaning.',
  'me.5l': 'The 20 are candidates, and the model picks the ones that match the question.',
  'me.6p': 'I didn’t preload the stored conversations into the prompt for every question. Most questions don’t need past conversations, and preloading would spend that many more tokens on every one.',
  'me.6n': 'Measured on the embedded messages, a Korean character came to about one token, so this was about 450,000 tokens a month, and the cost was under one cent.',

  /* 부르지 않은 메시지에 먼저 답하기 */
  'f.1k': 'Replying first to messages that weren’t addressed to the agent',
  'f.1h': 'The goal was for the agent to feel like one more colleague on the team.',
  'f.1l': 'With a colleague, you carry on a conversation casually in a thread, and when someone posts in a channel without addressing anyone, whoever knows the answer replies first. I wanted people to be able to treat the agent the same way.',
  'f.2l': 'A good share of the questions posted in a channel can be answered by looking at code or data, and for those, getting an answer right away matters more than who gives it.',
  'f.2p': 'As described above, the person asking had to wait until the person who knew the answer came back. To cut that waiting time, even for questions that aren’t important or urgent, I had the agent reply to messages that weren’t addressed to it when it could help.',
  'f.3l': 'Which messages it answers first is decided jointly by code and model.',
  'f.3p': 'The code passes to the channel session only messages that meet all of the following.',
  'f.3a': 'It was posted in a channel where auto-reply is allowed.',
  'f.3b': 'It is a top-level message, not a thread reply.',
  'f.3c': 'A person wrote it.',
  'f.3d': 'It doesn’t mention the agent.',
  'f.3e': 'It isn’t in a thread the agent has already entered.',
  'f.4l': 'Each channel where auto-reply is allowed has one channel session, and every time a top-level message appears, it reads the message and decides.',
  'f.4p': 'The only thing a channel session decides is whether to reply to that message. The only tool it has is “enter this thread,” so it cannot speak in Slack directly.',
  'f.5l': 'Whether to reply to a message it has been passed is up to the model.',
  'f.5p': 'The instructions give the criterion (reply if the agent can help) together with when to stay quiet.',
  'f.5a': 'When people are talking among themselves and haven’t asked the agent',
  'f.5b': 'When something already answered is asked again with no new information',
  'f.5c': 'When the message is wrapping up a conversation',
  'f.6l': 'There’s an example from late September where the agent actually answered a message that wasn’t addressed to it. When a message went up asking the app team to wire up the API for a new share feature, the agent replied first, 1 minute 30 seconds later.',
  'f.6p': 'The message tagged the app team, but the model judged it could help and replied. The agent found, in the iOS and Android code, how the existing share feature records history and where that call was missing in the new share feature, and wrote it up. It also pointed out that the same call was missing from project sharing in the same menu.',
  'f.r90': '1 min 30 s',
  'f.7l': 'Calling the model for every message raises an obvious cost question.',
  'f.7a': 'Only top-level messages written by people in channels where auto-reply is allowed went to the channel session, and the model was called within the usage of a Claude subscription.',
  'f.7p': 'Compared with the 10 minutes per question assumed earlier, I judged that the benefit of the agent answering first, like a colleague, outweighs the tokens spent on those messages.',

  /* 마치며 */
  'co.1k': 'Wrapping up',
  'co.1l': 'I estimate the questions the agent took on over 15 weeks at about 38 hours of developer time, on the assumption of an immediate response. What I cared about more than the number of questions was the range of work that can be handed to the agent.',
  'co.2l': 'Once the model judged meaning and the code decided execution, the code that manages conversation flow didn’t grow as features were added.',
  'co.3n': 'Newly handed-over work, such as creating tickets or changing code, had been in use for less than three weeks, so I didn’t count how much it was used.',
  'co.again': 'Back to start',

  /* 만든 사람 */
  'ct.k': 'Made by',
  'ct.name': 'Kunsang Lee <small lang="ko">이건상</small>',
  'ct.line': 'Backend developer. I planned, designed and ran an in-house AI agent; the code was written with Claude.',
  'ct.b1': 'Write-up 1',
  'ct.b2': 'Write-up 2',
};

/** 단추와 상태 글자 */
export const UI = {
  ko: {
    home: '처음으로', scenes: '장면', replies: '답글',
    soundOn: '소리 켜기', soundOff: '소리 끄기', read: '글로 읽기', scene: '장면으로 보기',
    langBtn: 'EN', langLabel: 'Switch to English', langOf: 'en',
    allow: '허용', deny: '거부',
  },
  en: {
    home: 'Back to start', scenes: 'Scenes', replies: 'Replies',
    soundOn: 'Sound', soundOff: 'Sound', read: 'Read as text', scene: 'View scenes',
    langBtn: '한국어', langLabel: '한국어로 보기', langOf: 'ko',
    allow: 'ALLOW', deny: 'DENY',
  },
};

/** 캔버스에 직접 쓰는 글자 */
export const CANVAS = {
  ko: { title: ['말뜻은 모델이', '실행 여부는 코드가'], mostly: ['대부분'], always: '반드시' },
  // 영어 제목은 가로로 쓴 짧은 줄을 위에서 아래로 놓는다: 앞 묶음은 먹, 뒤 묶음은 인주
  en: { title: [['The model', 'judges', 'meaning;'], ['the code', 'decides', 'whether to', 'execute']], mostly: ['most of', 'the time'], always: 'ALWAYS' },
};

const KEY = 'home-g:lang';
export function initialLang() { return window.__lang === 'en' ? 'en' : 'ko'; }
export function rememberLang(lang) {
  try { localStorage.setItem(KEY, lang); } catch { /* 저장하지 못해도 화면은 바뀐다 */ }
  try {
    const u = new URL(location.href);
    u.searchParams.set('lang', lang);
    history.replaceState(null, '', u);
  } catch { /* 주소를 못 바꿔도 그대로 둔다 */ }
}

const kept = new Map();     // 바꾸기 전 한국어 글
const keptAttr = new Map();
let koTitle = null, koDesc = null;

/** 화면의 글을 lang 으로 바꾼다. 한국어로 돌아갈 때는 처음 글을 그대로 되돌린다 */
export function applyLang(lang) {
  const en = lang === 'en', html = document.documentElement, ui = UI[lang] || UI.ko;
  html.lang = en ? 'en' : 'ko';
  if (koTitle == null) koTitle = document.title;
  document.title = en ? EN['doc.title'] : koTitle;
  const meta = document.querySelector('meta[name="description"]');
  if (meta) { if (koDesc == null) koDesc = meta.content; meta.content = en ? EN['doc.desc'] : koDesc; }
  for (const el of document.querySelectorAll('[data-t]')) {
    if (!kept.has(el)) kept.set(el, el.innerHTML);
    const v = en ? EN[el.dataset.t] : null;
    const next = v != null ? v : kept.get(el);
    if (el.innerHTML !== next) el.innerHTML = next;
  }
  for (const el of document.querySelectorAll('.scene[data-chapter]')) {
    if (!keptAttr.has(el)) keptAttr.set(el, el.dataset.chapter);
    el.dataset.chapter = (en && EN['ch.' + el.id]) || keptAttr.get(el);
  }
  for (const el of document.querySelectorAll('[data-t-label]')) {
    const k = el.dataset.tLabel.replace(/^ui\./, '');
    if (ui[k]) el.setAttribute('aria-label', ui[k]);
  }
  for (const a of document.querySelectorAll('a[data-href-en]')) {
    if (!a.dataset.hrefKo) a.dataset.hrefKo = a.getAttribute('href');
    a.setAttribute('href', en ? a.dataset.hrefEn : a.dataset.hrefKo);
  }
  html.classList.remove('i18n-wait');
  return ui;
}
