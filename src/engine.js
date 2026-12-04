/**
 * GitHub 汉化脚本 v2 —— 引擎
 *
 * 设计目标（对应反馈的四个问题）：
 *   1. 效果：词库来自上游 + 本仓库 overrides.json 修正层；整词匹配、保留空白、不破坏子节点。
 *   2. 覆盖：把「各页面译法一致」的词条提取为全局词库，任何页面都可命中；
 *            页面差异条目按页面优先；属性 / Shadow DOM / Turbo 软导航一并覆盖。
 *   3. 延迟：document-start 就监听 DOM，解析中的节点在首次绘制前替换；
 *            不等待 React 空闲，不做 800/1600/3000ms 的定时补翻。
 *   4. 更新：构建产物带版本号；运行时从 GitHub/jsDelivr 拉取新版词库并缓存，
 *            不依赖脚本管理器重新安装脚本。
 *
 * 构建期会替换 META / CORE 两个占位符。
 */
(function (window, document) {
    'use strict';

    /* =========================== 构建期常量 =========================== */

    const META = /*__META__*/null;
    const CORE = /*__CORE__*/null;

    const CFG = {
        LANG: 'zh-CN',
        DEBUG: false,
        MAX_TEXT: 800,
        TRANS_CACHE_MAX: 30000,
        MISSING_MAX: 3000,
        SYNC_TTL: 6 * 60 * 60 * 1000,
        SYNC_FAIL_TTL: 60 * 60 * 1000,
        // 词库更新源：jsDelivr 主源 + 备用源（@main 永远指向仓库最新提交）
        DICT_URLS: [
            'https://cdn.jsdelivr.net/gh/FVsonar/github-chinese@latest/dist/dict.js',
            'https://fastly.jsdelivr.net/gh/FVsonar/github-chinese@latest/dist/dict.js',
            'https://gcore.jsdelivr.net/gh/FVsonar/github-chinese@latest/dist/dict.js',
            'https://testingcf.jsdelivr.net/gh/FVsonar/github-chinese@latest/dist/dict.js',
            'https://raw.githubusercontent.com/FVsonar/github-chinese/main/dist/dict.js',
            'https://cdn.jsdelivr.net/gh/FVsonar/github-chinese@main/dist/dict.js'
        ],
        // 页面类型无法识别时的兜底映射
        PAGE_BASE: {
            'repository/': 'repository',
            'settings/': 'settings',
            'orgs/': 'orgs',
            'page-profile/': 'page-profile'
        },
        // 不进入子树遍历的选择器（用户内容 / 代码 / 编辑器）
        HARD_IGNORE: [
            'script', 'style', 'noscript', 'template', 'svg', 'title',
            'code', 'pre', 'kbd', 'samp',
            '.highlight', '.notranslate', '[translate="no"]',
            '.blob-code', '.blob-code-inner', '.cm-editor', '.CodeMirror', '.js-file-line', '.cm-scroller',
            '.monaco-editor', '.ace_editor', '.react-code-text', '.react-code-line',
            '.diff-table', '.diff-hunk',
            '.markdown-body', '.comment-body', '.js-comment-body', '[data-testid="comment-body"]',
            '.commit-title', '.commit-desc', '.commit-message', '[data-testid="commit-message"]',
            '.js-issue-title', '.issue-title', '[data-testid="issue-title"]',
            '.pr-title', '[data-testid="pull-request-title"]',
            '.PRIVATE_TreeView-item-content-text', 'tr.react-directory-row',
            '.AppHeader-context-full', '[itemprop="name"]',
            'nav[data-testid="breadcrumbs"]', 'div[data-testid="breadcrumbs-filename"]',
            'table.highlight', '#readme', '.readme',
            '.QueryBuilder', '[data-testid="query-builder"]', '#qb-input-query'
        ].join(', '),
        // 只阻止文本翻译、但仍需翻译属性的元素（输入框占位符等）
        TEXT_ONLY_SKIP: 'textarea',
        // 需要监听并翻译的属性
        ATTRS: [
            'placeholder', 'title', 'aria-label', 'aria-description',
            'data-confirm', 'data-confirm-text', 'data-confirm-cancel-text',
            'data-visible-text', 'label'
        ],
        ATTR_WATCH: [
            'placeholder', 'title', 'aria-label', 'aria-description',
            'data-confirm', 'data-confirm-text', 'data-confirm-cancel-text',
            'data-visible-text', 'label', 'value'
        ],
        // 形似 URL / 邮箱 / 文件名 / 代码片段的文本不做翻译
        SKIP_RE: [
            /^(?:https?:\/\/|mailto:|tel:|www\.)/i,
            /^[\w.+-]+@[\w.-]+\.\w+$/,
            /^[@#][\w.-]+$/,
            /^[\w.-]+\/[\w./-]+$/,
            /^[\w.-]+\.(?:js|ts|jsx|tsx|json|md|mdx|yml|yaml|html|css|scss|py|go|rs|java|c|cpp|h|sh|ps1|toml|lock|svg|png|jpe?g|gif|webp|ico|txt|log|xml|gradle|mod|sum)$/i,
            /^(?:is|state|label|author|assignee|sort|type|repo|org|user|language|milestone|project|review|status|reason|draft|linked|comments|interactions|created|updated|merged|closed):\S+$/i,
            /^(?:[a-f0-9]{7,40})$/i
        ]
    };

    /* =========================== GM 兼容层 =========================== */

    const GM = {
        get(key, def) {
            try {
                if (typeof GM_getValue === 'function') return GM_getValue(key, def);
            } catch (e) { /* 忽略 */ }
            try {
                const raw = window.localStorage.getItem('ghc2:' + key);
                return raw === null ? def : JSON.parse(raw);
            } catch (e) { return def; }
        },
        set(key, value) {
            try {
                if (typeof GM_setValue === 'function') { GM_setValue(key, value); return true; }
            } catch (e) { /* 忽略 */ }
            try {
                window.localStorage.setItem('ghc2:' + key, JSON.stringify(value));
                return true;
            } catch (e) { return false; }
        },
        menu(label, fn) {
            try {
                if (typeof GM_registerMenuCommand === 'function') return GM_registerMenuCommand(label, fn);
            } catch (e) { /* 忽略 */ }
            return null;
        },
        unmenu(id) {
            try {
                if (id !== null && typeof GM_unregisterMenuCommand === 'function') GM_unregisterMenuCommand(id);
            } catch (e) { /* 忽略 */ }
        },
        style(css) {
            try {
                if (typeof GM_addStyle === 'function') { GM_addStyle(css); return; }
            } catch (e) { /* 忽略 */ }
            const el = document.createElement('style');
            el.textContent = css;
            (document.head || document.documentElement).appendChild(el);
        },
        notify(text) {
            try {
                if (typeof GM_notification === 'function') {
                    GM_notification({ text: text, title: 'GitHub 汉化脚本', timeout: 4000 });
                }
            } catch (e) { /* 忽略 */ }
        },
        clipboard(text) {
            try {
                if (typeof GM_setClipboard === 'function') { GM_setClipboard(text); return true; }
            } catch (e) { /* 忽略 */ }
            try {
                if (navigator.clipboard && navigator.clipboard.writeText) {
                    navigator.clipboard.writeText(text);
                    return true;
                }
            } catch (e) { /* 忽略 */ }
            return false;
        },
        http(opts) {
            if (typeof GM_xmlhttpRequest === 'function') {
                try { return GM_xmlhttpRequest(opts); } catch (e) { /* 回退 fetch */ }
            }
            const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
            fetch(opts.url, {
                method: opts.method || 'GET',
                headers: opts.headers || {},
                body: opts.data,
                signal: ctrl ? ctrl.signal : undefined,
                credentials: 'omit'
            }).then(function (res) {
                return res.text().then(function (text) {
                    if (res.ok) opts.onload && opts.onload({ status: res.status, responseText: text });
                    else opts.onerror && opts.onerror({ status: res.status });
                });
            }).catch(function (err) {
                opts.onerror && opts.onerror(err);
            });
            return { abort: function () { ctrl && ctrl.abort(); } };
        }
    };

    /* =========================== 状态 =========================== */

    const EMPTY = Object.freeze(Object.create(null));

    const S = {
        dict: null,
        pageType: null,
        chain: [],
        delta: EMPTY,
        force: EMPTY,
        regex: [],
        titleStatic: EMPTY,
        titleRegex: [],
        selectors: [],
        ignore: CFG.HARD_IGNORE,
        cache: new Map(),
        regexCache: new Map(),
        missing: new Map(),
        enabled: true,
        collectMissing: false,
        observer: null,
        observedRoot: null,
        observedShadow: new WeakSet(),
        lastUrl: '',
        lastTitle: '',
        sweepKey: '',
        navTimer: null,
        booted: false,
        syncing: false,
        menuIds: [],
        langObserver: null
    };

    /* =========================== 小工具 =========================== */

    const hasOwn = Object.prototype.hasOwnProperty;
    function owns(obj, key) { return obj != null && hasOwn.call(obj, key); }
    function str(v) { return typeof v === 'string' ? v : ''; }
    function debug() {
        if (!CFG.DEBUG) return;
        try { console.log.apply(console, ['[GHC]'].concat([].slice.call(arguments))); } catch (e) { /* 忽略 */ }
    }
    const CJK_RE = /[\u3400-\u9fff\uf900-\ufaff]/;
    const LATIN_RE = /[A-Za-z]{2}/;
    const WS_RE = /[\s\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+/g;

    function normalize(text) {
        if (typeof text !== 'string') return '';
        return text
            .replace(/[\u200b\u200c\u200d\u2060\ufeff]/g, '')
            .replace(/[\u2018\u2019]/g, "'")
            .replace(/[\u201c\u201d]/g, '"')
            .replace(WS_RE, ' ')
            .trim();
    }

    function genValue(meta) {
        return meta && typeof meta.g === 'string' ? meta.g : '';
    }

    /* =========================== 词库加载 =========================== */

    function dictRank(d) {
        return d && d.m && d.m.k === 'full' ? 2 : 1;
    }

    function validDict(d) {
        return !!d && typeof d === 'object' && !!d.m && typeof d.m.g === 'string'
            && !!d.p && !!d.u && typeof d.u === 'object';
    }

    function readCache() {
        let raw = null;
        try { raw = GM.get('ghc.cache', ''); } catch (e) { return null; }
        if (typeof raw !== 'string' || raw.length < 64) return null;
        try {
            const parsed = JSON.parse(raw);
            if (!parsed || !validDict(parsed.d)) return null;
            return parsed.d;
        } catch (e) { return null; }
    }

    function saveCache(d) {
        if (!validDict(d)) return;
        try {
            const payload = JSON.stringify({ g: d.m.g, d: d });
            if (payload.length > 8 * 1024 * 1024) return;
            GM.set('ghc.cache', payload);
        } catch (e) { debug('缓存词库失败', e); }
    }

    function pickDict() {
        const candidates = [];
        if (typeof GHC_DICT !== 'undefined' && validDict(GHC_DICT)) candidates.push({ d: GHC_DICT, src: 'require' });
        if (window.GHC_DICT && validDict(window.GHC_DICT)) candidates.push({ d: window.GHC_DICT, src: 'window' });
        if (validDict(CORE)) candidates.push({ d: CORE, src: 'core' });
        const cached = readCache();
        if (validDict(cached)) candidates.push({ d: cached, src: 'cache' });
        if (!candidates.length) return null;
        candidates.sort(function (a, b) {
            const ga = genValue(a.d.m);
            const gb = genValue(b.d.m);
            if (gb !== ga) return gb > ga ? 1 : -1;
            return dictRank(b.d) - dictRank(a.d);
        });
        return candidates[0];
    }

    /* =========================== 页面上下文 =========================== */

    function baseType(type) {
        if (!type) return null;
        const keys = Object.keys(CFG.PAGE_BASE);
        for (let i = 0; i < keys.length; i++) {
            if (type.indexOf(keys[i]) === 0) return CFG.PAGE_BASE[keys[i]];
        }
        return null;
    }

    function pageChain(type) {
        const chain = [];
        if (type) chain.push(type);
        const base = baseType(type);
        if (base && chain.indexOf(base) < 0) chain.push(base);
        return chain;
    }

    // 早期（body 尚未解析）也能工作的页面识别；meta / body class 就绪后再精确一次
    const RESERVED = [
        'settings', 'notifications', 'explore', 'marketplace', 'orgs', 'users', 'login',
        'logout', 'signup', 'join', 'pricing', 'features', 'topics', 'trending', 'collections',
        'sponsors', 'search', 'issues', 'pulls', 'new', 'import', 'dashboard', 'feed', 'home',
        'copilot', 'models', 'spark', 'apps', 'marketplace', 'account', 'codespaces',
        'security', 'enterprise', 'enterprises', 'site', 'about', 'contact', 'customer-stories',
        'readme', 'solutions', 'resources', 'team', 'events', 'github-copilot', 'education',
        'sitemap', 'stars', 'watching', 'discussions', 'projects', 'packages', 'organizations'
    ];

    function pathPageType() {
        const host = location.hostname;
        if (host === 'gist.github.com') return 'gist';
        if (host === 'www.githubstatus.com' || host === 'githubstatus.com') return 'status';
        if (host === 'skills.github.com') return 'skills';
        if (host === 'education.github.com') return 'education';
        if (host !== 'github.com' && host !== 'www.github.com') return null;

        const path = location.pathname;
        const segs = path.split('/').filter(Boolean);
        const conf = (S.dict && S.dict.c) || {};

        // 会话 / 登录页
        if (document.body && document.body.classList.contains('session-authentication')) return 'session-authentication';

        if (path === '/') {
            const loggedIn = document.body && document.body.classList.contains('logged-in');
            const type = loggedIn ? 'dashboard' : 'homepage';
            return pageExists(type) ? type : null;
        }

        // meta 是 GitHub 最可靠的页面标识
        const meta = document.head && document.head.querySelector('meta[name="analytics-location"]');
        const metaLoc = meta ? meta.getAttribute('content') || '' : '';

        // 用户资料页
        if (document.body && document.body.classList.contains('page-profile') || metaLoc === '/<user-name>') {
            const tab = new URLSearchParams(location.search).get('tab');
            const sub = path.indexOf('/stars') >= 0 ? 'page-profile/stars'
                : tab ? 'page-profile/' + tab
                    : 'page-profile';
            return pageExists(sub) ? sub : 'page-profile';
        }

        // 仓库页：meta 可能滞后于 SPA 导航，路径形状更可靠
        const repoShape = segs.length >= 2 && RESERVED.indexOf(segs[0]) < 0 && segs[0].indexOf('<') < 0;
        const isRepo = repoShape
            || (/\/<user-name>\/<repo-name>/.test(metaLoc) && segs.length >= 2 && RESERVED.indexOf(segs[0]) < 0);
        if (isRepo) {
            const re = conf.rprepo;
            if (re) {
                try {
                    const m = path.match(new RegExp(re.s, re.f));
                    if (m && m[1]) {
                        const sub = 'repository/' + m[1];
                        return pageExists(sub) ? sub : 'repository';
                    }
                } catch (e) { /* 忽略 */ }
            }
            return 'repository';
        }

        // 组织页
        if (segs[0] === 'orgs' || segs[0] === 'organizations' || /\/<org-login>/.test(metaLoc)) {
            const sub = segs[0] === 'orgs' && segs[1] && segs[2] ? 'orgs/' + segs[2] : 'orgs';
            return pageExists(sub) ? sub : 'orgs';
        }

        // 设置页
        if (segs[0] === 'settings') {
            const sub = segs[1] ? 'settings/' + segs[1] : 'settings';
            return pageExists(sub) ? sub : 'settings';
        }

        // 其余走 conf.rePagePath
        const re = conf.rp;
        if (re) {
            try {
                const m = path.match(new RegExp(re.s, re.f));
                if (m) {
                    const name = m[1] || m[m.length - 1];
                    if (name && pageExists(name)) return name;
                }
            } catch (e) { /* 忽略 */ }
        }

        // 单段路径 → 资料页
        if (segs.length === 1 && RESERVED.indexOf(segs[0]) < 0) {
            return pageExists('page-profile') ? 'page-profile' : null;
        }
        return null;
    }

    function pageExists(type) {
        if (!type || !S.dict) return false;
        return owns(S.dict.x, type) || owns(S.dict.r, type)
            || owns(S.dict.t, type) || owns(S.dict.z, type)
            || owns(S.dict.c.ig, type) || owns(S.dict.c.im, type)
            || !!(S.dict.pages && S.dict.pages[type]);
    }

    function buildContext(type) {
        const d = S.dict;
        if (!d) return;
        const dX = d.x || {};
        const dR = d.r || {};
        const dT = d.t || {};
        const dZ = d.z || {};
        const prevType = S.pageType;
        S.pageType = type || null;
        if (prevType !== S.pageType) S.cache.clear();
        S.chain = pageChain(S.pageType);

        let mergedDelta = null;
        for (let i = S.chain.length - 1; i >= 0; i--) {
            const delta = dX[S.chain[i]];
            if (!delta) continue;
            if (!mergedDelta) mergedDelta = Object.create(null);
            const keys = Object.keys(delta);
            for (let j = 0; j < keys.length; j++) mergedDelta[keys[j]] = delta[keys[j]];
        }
        S.delta = mergedDelta || EMPTY;
        S.force = d.o && d.o.force && typeof d.o.force === 'object' ? d.o.force : EMPTY;

        // 项目级强制覆盖优先于页面差异
        if (S.force !== EMPTY && S.delta !== EMPTY) {
            const merged = Object.create(null);
            for (const k in S.delta) merged[k] = S.delta[k];
            for (const k in S.force) merged[k] = S.force[k];
            S.delta = merged;
        } else if (S.force !== EMPTY) {
            S.delta = S.force;
        }

        // 正则：页面链（具体 → 基础）+ 公共
        const rules = [];
        for (let i = 0; i < S.chain.length; i++) {
            const list = dR[S.chain[i]];
            if (Array.isArray(list)) rules.push.apply(rules, list);
        }
        if (Array.isArray(d.p.r)) rules.push.apply(rules, d.p.r);
        S.regex = compileRules(rules);

        // 标题
        S.titleStatic = EMPTY;
        S.titleRegex = [];
        for (let i = 0; i < S.chain.length; i++) {
            const t = dT[S.chain[i]];
            if (!t) continue;
            if (S.titleStatic === EMPTY && t.s && Object.keys(t.s).length) S.titleStatic = t.s;
            if (!S.titleRegex.length && Array.isArray(t.r) && t.r.length) S.titleRegex = compileRules(t.r);
        }
        if (Array.isArray(d.p.t.r) && d.p.t.r.length) S.titleRegex = S.titleRegex.concat(compileRules(d.p.t.r));

        // 选择器
        S.selectors = [];
        for (let i = 0; i < S.chain.length; i++) {
            const z = dZ[S.chain[i]];
            if (Array.isArray(z)) S.selectors.push.apply(S.selectors, z);
        }

        // 忽略选择器：硬编码 + 公共 + 页面链。上游把顶栏/搜索框/input 也放进忽略列表，
        // v2 需要翻译顶栏和占位符，因此这里只吸收「用户内容」类规则。
        const ignore = [CFG.HARD_IGNORE];
        const ig = d.c && d.c.ig;
        if (ig) {
            if (Array.isArray(ig['*'])) ignore.push.apply(ignore, ig['*'].filter(keepIgnore));
            for (let i = 0; i < S.chain.length; i++) {
                if (Array.isArray(ig[S.chain[i]])) ignore.push.apply(ignore, ig[S.chain[i]].filter(keepIgnore));
            }
        }
        if (d.o && Array.isArray(d.o.ignoreExtra)) ignore.push.apply(ignore, d.o.ignoreExtra);
        S.ignore = ignore.join(', ');
    }

    function keepIgnore(sel) {
        if (typeof sel !== 'string' || !sel) return false;
        // 这些旧规则会阻断 v2 的覆盖率目标
        if (/^header\.GlobalNav/.test(sel)) return false;
        if (/^qbsearch-input/.test(sel)) return false;
        // 登录态仓库侧栏的 Releases / Packages / Contributors / Languages 常用 li.mt-2
        if (sel === 'li.mt-2') return false;
        if (/^input$/.test(sel) || /^textarea$/.test(sel)) return false;
        if (/contenteditable/.test(sel)) return false;
        return true;
    }

    function compileRules(list) {
        const out = [];
        for (let i = 0; i < list.length; i++) {
            const r = list[i];
            if (!Array.isArray(r) || typeof r[0] !== 'string') continue;
            const key = r[0] + '\u0000' + (r[1] || '');
            let re = S.regexCache.get(key);
            if (re === undefined) {
                try { re = new RegExp(r[0], r[1] || ''); } catch (e) { re = null; }
                S.regexCache.set(key, re);
            }
            if (re) out.push([re, r[2] == null ? '' : String(r[2])]);
        }
        return out;
    }

    /* =========================== 翻译核心 =========================== */

    function lookup(text) {
        const d = S.dict;
        if (!d) return null;
        if (S.delta !== EMPTY && owns(S.delta, text)) return S.delta[text];
        if (d.p && owns(d.p.s, text)) return d.p.s[text];
        if (d.u && owns(d.u, text)) return d.u[text];
        return null;
    }

    const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
    const WEEKDAYS = { sun: '周日', mon: '周一', tue: '周二', wed: '周三', thu: '周四', fri: '周五', sat: '周六' };
    const DATE_RE = /^(?:on\s+)?(?:(sun|mon|tue|wed|thu|fri|sat)[a-z]*\.?,?\s+)?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?(?:\s+(\d{4}))?$/i;
    const REL_RE = /^(?:in\s+)?(\d+)\s+(second|minute|hour|day|week|month|year)s?(?:\s+(ago|from now))?$/i;
    const UNIT_ZH = { second: '秒', minute: '分钟', hour: '小时', day: '天', week: '周', month: '个月', year: '年' };

    function dateToChinese(text) {
        const m = DATE_RE.exec(text);
        if (!m) return null;
        const month = MONTHS[m[2].slice(0, 3).toLowerCase()];
        if (!month) return null;
        const day = Number(m[3]);
        const year = m[4] ? Number(m[4]) : 0;
        if (!day || day > 31) return null;
        const week = m[1] ? '，' + (WEEKDAYS[m[1].slice(0, 3).toLowerCase()] || '') : '';
        return (year ? year + '年' : '') + month + '月' + day + '日' + week;
    }

    function relativeToChinese(text) {
        const low = text.toLowerCase();
        if (low === 'just now' || low === 'now') return '刚刚';
        if (low === 'yesterday') return '昨天';
        if (low === 'today') return '今天';
        const m = REL_RE.exec(text);
        if (!m) return null;
        const n = Number(m[1]);
        const unit = UNIT_ZH[m[2].toLowerCase()];
        if (!unit || !n) return null;
        if (m[3] && m[3].toLowerCase() === 'ago') return n + ' ' + unit + '前';
        if (/^in\s+/i.test(text) || (m[3] && m[3].toLowerCase() === 'from now')) return n + ' ' + unit + '后';
        return null;
    }

    function applyRegex(text) {
        const rules = S.regex;
        for (let i = 0; i < rules.length; i++) {
            const re = rules[i][0];
            const rep = rules[i][1];
            let out;
            try { out = text.replace(re, rep); } catch (e) { continue; }
            if (out !== text && out) return out;
        }
        return null;
    }

    function shouldSkipText(text) {
        if (!text || text.length < 2 || text.length > CFG.MAX_TEXT) return true;
        if (CJK_RE.test(text)) return true;
        if (!LATIN_RE.test(text)) return true;
        if (CFG.SKIP_RE.some(function (re) { return re.test(text); })) return true;
        return false;
    }

    function translate(raw) {
        if (!S.dict || !S.enabled) return null;
        if (typeof raw !== 'string' || raw.length < 2 || raw.length > CFG.MAX_TEXT) return null;
        if (raw.length > 2 && CJK_RE.test(raw)) return null;
        if (!LATIN_RE.test(raw)) return null;

        const core = normalize(raw);
        if (!core || core.length < 2) return null;
        if (CFG.SKIP_RE.some(function (re) { return re.test(core); })) return null;

        const cached = S.cache.get(core);
        if (cached !== undefined) return cached;

        let out = lookup(core);
        if (out == null) out = dateToChinese(core);
        if (out == null) out = relativeToChinese(core);
        if (out == null) out = applyRegex(core);
        if (typeof out === 'string' && normalize(out) === core) out = null;
        if (out != null && typeof out !== 'string') out = null;

        if (out == null && S.collectMissing) recordMissing(core);
        if (S.cache.size >= CFG.TRANS_CACHE_MAX) S.cache.clear();
        S.cache.set(core, out);
        return out;
    }

    // 保留原文首尾空白，避免破坏内联布局
    function translateTextValue(raw) {
        const out = translate(raw);
        if (out == null) return null;
        const lead = raw.match(/^\s*/)[0];
        const trail = raw.match(/\s*$/)[0];
        return lead + out + trail;
    }

    function translateAttrValue(raw) {
        const out = translate(raw);
        return out == null ? null : out;
    }

    /* =========================== DOM 处理 =========================== */

    function isIgnoredElement(el) {
        if (!el || el.nodeType !== 1) return false;
        const sel = S.ignore;
        if (!sel) return false;
        try { return el.matches(sel); } catch (e) { return false; }
    }

    function handleText(node) {
        if (!node || node.nodeType !== 3) return;
        const parent = node.parentElement;
        if (!parent) return;
        if (parent.localName === 'textarea' || parent.isContentEditable) return;
        const out = translateTextValue(node.data);
        if (out != null && out !== node.data) node.data = out;
    }

    function handleAttrs(el) {
        for (let i = 0; i < CFG.ATTRS.length; i++) {
            const name = CFG.ATTRS[i];
            if (!el.hasAttribute || !el.hasAttribute(name)) continue;
            const value = el.getAttribute(name);
            if (!value) continue;
            const out = translateAttrValue(value);
            if (out != null && out !== value) {
                try { el.setAttribute(name, out); } catch (e) { /* 忽略 */ }
            }
        }
        if (el.localName === 'input') {
            const type = (el.getAttribute('type') || '').toLowerCase();
            if (type === 'button' || type === 'submit' || type === 'reset') {
                const value = el.getAttribute('value');
                const out = value && translateAttrValue(value);
                if (out && out !== value) el.setAttribute('value', out);
            }
        }
    }

    function traverseShadowRoot(root) {
        if (!root || S.observedShadow.has(root)) return;
        S.observedShadow.add(root);
        try {
            if (S.observer) S.observer.observe(root, { childList: true, subtree: true, characterData: true });
        } catch (e) { /* 忽略 */ }
        traverse(root);
    }

    function handleElement(el) {
        if (!el || el.nodeType !== 1) return;
        handleAttrs(el);
        if (el.shadowRoot) traverseShadowRoot(el.shadowRoot);
        if (el.localName === 'relative-time' || el.localName === 'time-ago') {
            // 这些元素的可见文本在 shadow DOM 里，上面已经遍历；这里处理 "on " 前缀
            const shadow = el.shadowRoot;
            if (shadow) {
                const walker = document.createTreeWalker(shadow, NodeFilter.SHOW_TEXT);
                let n;
                while ((n = walker.nextNode())) {
                    if (/^\s*on\s+/i.test(n.data)) n.data = n.data.replace(/^(\s*)on\s+/i, '$1');
                }
            }
        }
    }

    function traverse(root) {
        if (!root) return;
        if (root.nodeType === 3) { handleText(root); return; }
        if (root.nodeType !== 1 && root.nodeType !== 11) return;
        if (root.nodeType === 1 && isInIgnored(root)) return;

        if (root.nodeType === 1) handleElement(root);

        const walker = document.createTreeWalker(
            root,
            NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
            {
                acceptNode: function (node) {
                    if (node.nodeType === 1) {
                        return isIgnoredElement(node) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
                    }
                    if (node.nodeType === 3) {
                        if (node.length > CFG.MAX_TEXT) return NodeFilter.FILTER_REJECT;
                        return NodeFilter.FILTER_ACCEPT;
                    }
                    return NodeFilter.FILTER_REJECT;
                }
            }
        );
        let node;
        while ((node = walker.nextNode())) {
            if (node.nodeType === 1) handleElement(node);
            else handleText(node);
        }
    }

    function sweep(force) {
        if (!document.body || !S.dict || !S.enabled) return;
        const key = location.href + '|' + (document.body ? 'b' : '');
        if (!force && S.sweepKey === key) return;
        S.sweepKey = key;
        const started = performance.now();
        try { traverse(document.body); } catch (e) { console.error('[GHC] 遍历出错', e); }
        applySelectors();
        translateTitle();
        const cost = performance.now() - started;
        if (cost > 80) debug('全页遍历耗时', cost.toFixed(1) + 'ms');
    }

    function applySelectors() {
        if (!S.selectors || !S.selectors.length) return;
        for (let i = 0; i < S.selectors.length; i++) {
            const sel = S.selectors[i][0];
            const text = S.selectors[i][1];
            if (typeof sel !== 'string' || typeof text !== 'string') continue;
            let list;
            try { list = document.querySelectorAll(sel); } catch (e) { continue; }
            for (let j = 0; j < list.length; j++) {
                if (list[j].textContent !== text) list[j].textContent = text;
            }
        }
    }

    /* =========================== 标题 =========================== */

    function translateTitle() {
        if (!S.enabled || !S.dict) return;
        const title = document.title;
        if (!title || title === S.lastTitle) return;
        S.lastTitle = title;

        let out = owns(S.titleStatic, title) ? S.titleStatic[title] : null;
        if (out == null) {
            for (let i = 0; i < S.titleRegex.length; i++) {
                const candidate = title.replace(S.titleRegex[i][0], S.titleRegex[i][1]);
                if (candidate !== title) { out = candidate; break; }
            }
        }
        if (out == null && S.dict.p && S.dict.p.t) {
            if (owns(S.dict.p.t.s, title)) out = S.dict.p.t.s[title];
            else if (Array.isArray(S.dict.p.t.r)) {
                const rules = compileRules(S.dict.p.t.r);
                for (let i = 0; i < rules.length; i++) {
                    const candidate = title.replace(rules[i][0], rules[i][1]);
                    if (candidate !== title) { out = candidate; break; }
                }
            }
        }
        if (typeof out === 'string' && out && out !== title) {
            S.lastTitle = out;
            document.title = out;
        }
    }

    /* =========================== 未翻译词条收集 =========================== */

    function recordMissing(text) {
        if (text.length > 80) return;
        const words = text.split(' ').length;
        if (words > 10) return;
        if (S.missing.size >= CFG.MISSING_MAX) return;
        const key = text;
        const entry = S.missing.get(key);
        if (entry) entry.n++;
        else S.missing.set(key, { t: text, p: S.pageType || '', u: location.pathname, n: 1 });
    }

    function saveMissing() {
        if (!S.missing.size) return;
        try { GM.set('ghc.missing', JSON.stringify(Array.from(S.missing.values()))); } catch (e) { /* 忽略 */ }
    }

    function exportMissing() {
        const rows = Array.from(S.missing.values()).sort(function (a, b) { return b.n - a.n; });
        const text = JSON.stringify(rows, null, 2);
        const copied = GM.clipboard(text);
        alert('已收集 ' + rows.length + ' 条未翻译文本。' + (copied ? '\n已复制到剪贴板。' : '\n复制失败，请在控制台查看。'));
        if (!copied) console.log('[GHC] 未翻译词条：\n' + text);
    }

    /* =========================== MutationObserver =========================== */

    function isInIgnored(el) {
        if (!el || !S.ignore) return false;
        try { return !!el.closest(S.ignore); } catch (e) { return false; }
    }

    function onMutations(mutations) {
        try { handleMutations(mutations); } catch (e) { console.error('[GHC] DOM 处理出错', e); }
    }

    function handleMutations(mutations) {
        if (!S.enabled || !S.dict) return;
        if (location.href !== S.lastUrl) scheduleNav();

        const added = [];
        const texts = new Set();
        const attrs = new Set();
        for (let i = 0; i < mutations.length; i++) {
            const m = mutations[i];
            if (m.type === 'characterData') {
                const t = m.target;
                if (t && t.nodeType === 3 && t.parentElement && !isInIgnored(t.parentElement) && t.parentElement.localName !== 'textarea') {
                    texts.add(t);
                }
            } else if (m.type === 'attributes') {
                if (m.target && m.target.nodeType === 1 && !isInIgnored(m.target)) attrs.add(m.target);
            } else {
                for (let j = 0; j < m.addedNodes.length; j++) {
                    const n = m.addedNodes[j];
                    if (n.nodeType === 3) {
                        if (n.parentElement && !isInIgnored(n.parentElement)) texts.add(n);
                    } else if (n.nodeType === 1) {
                        added.push(n);
                    }
                }
            }
        }

        attrs.forEach(handleAttrs);
        texts.forEach(handleText);

        if (added.length) {
            // 祖先已包含在集合里时，后代不需要重复遍历
            const roots = new Set();
            for (let i = 0; i < added.length; i++) {
                const node = added[i];
                let dup = false;
                let parent = node.parentNode;
                while (parent && parent.nodeType === 1) {
                    if (roots.has(parent)) { dup = true; break; }
                    parent = parent.parentNode;
                }
                if (!dup) roots.add(node);
            }
            roots.forEach(traverse);
        }
        translateTitle();
    }

    function ensureObserver() {
        const root = document.documentElement;
        if (!root) return false;
        if (S.observer && S.observedRoot === root) return true;
        if (S.observer) S.observer.disconnect();
        S.observer = new MutationObserver(onMutations);
        S.observer.observe(root, {
            childList: true,
            subtree: true,
            characterData: true,
            attributes: true,
            attributeFilter: CFG.ATTR_WATCH
        });
        S.observedRoot = root;
        return true;
    }

    /* =========================== 导航 / 事件 =========================== */

    function scheduleNav() {
        if (S.navTimer) return;
        S.navTimer = window.setTimeout(function () {
            S.navTimer = null;
            applyNav();
        }, 0);
    }

    function applyNav() {
        S.lastUrl = location.href;
        buildContext(pickPageType());
        ensureObserver();
        sweep(true);
        translateTitle();
    }

    function pickPageType() {
        try { return pathPageType(); } catch (e) { return null; }
    }

    function patchHistory() {
        if (!window.history || window.history.__ghcPatched) return;
        try {
            window.history.__ghcPatched = true;
            ['pushState', 'replaceState'].forEach(function (name) {
                const original = window.history[name];
                if (typeof original !== 'function') return;
                window.history[name] = function () {
                    const result = original.apply(this, arguments);
                    scheduleNav();
                    return result;
                };
            });
        } catch (e) { /* 忽略 */ }
    }

    function hookEvents() {
        document.addEventListener('turbo:load', scheduleNav, true);
        document.addEventListener('turbo:render', scheduleNav, true);
        document.addEventListener('turbo:before-render', function (event) {
            const body = event && event.detail && event.detail.newBody;
            if (!body) return;
            // 插入前先把新 body 翻一遍，减少 Turbo 切换时的英文闪现
            buildContext(pickPageType());
            traverse(body);
        }, true);
        document.addEventListener('pjax:end', scheduleNav, true);
        document.addEventListener('soft-nav:end', scheduleNav, true);
        document.addEventListener('soft-nav:react-done', scheduleNav, true);
        window.addEventListener('popstate', scheduleNav, true);
        window.addEventListener('urlchange', scheduleNav, true);
        patchHistory();
    }

    /* =========================== 词库在线更新 =========================== */

    function parseDictText(text) {
        if (typeof text !== 'string' || text.length < 64 || text.length > 8 * 1024 * 1024) return null;
        const start = text.indexOf('{');
        const end = text.lastIndexOf('}');
        if (start < 0 || end <= start) return null;
        try {
            const d = JSON.parse(text.slice(start, end + 1));
            return validDict(d) ? d : null;
        } catch (e) { return null; }
    }

    function requestOne(url, done) {
        GM.http({
            method: 'GET',
            url: url,
            timeout: 15000,
            headers: {},
            onload: function (res) {
                if (res.status >= 200 && res.status < 300) done(null, res.responseText);
                else done(new Error('HTTP ' + res.status));
            },
            onerror: function (err) { done(err || new Error('network')); },
            ontimeout: function () { done(new Error('timeout')); }
        });
    }

    function fetchDict(urls, index, done) {
        if (index >= urls.length) return done(new Error('all sources failed'));
        requestOne(urls[index], function (err, text) {
            if (err) return fetchDict(urls, index + 1, done);
            const d = parseDictText(text);
            if (!d) return fetchDict(urls, index + 1, done);
            done(null, d);
        });
    }

    function syncDict(force) {
        if (!S.dict || S.syncing) return;
        if (!force) {
            const last = Number(GM.get('ghc.lastCheck', 0)) || 0;
            if (Date.now() - last < CFG.SYNC_TTL) return;
        }
        S.syncing = true;
        GM.set('ghc.lastCheck', Date.now());
        const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
        const urls = CFG.DICT_URLS.map(function (u) { return u + '?v=' + stamp; });
        fetchDict(urls, 0, function (err, d) {
            S.syncing = false;
            if (err || !d) {
                GM.set('ghc.lastCheck', Date.now() - CFG.SYNC_TTL + CFG.SYNC_FAIL_TTL);
                debug('词库同步失败', err && err.message);
                return;
            }
            const currentGen = genValue(S.dict.m);
            const newer = genValue(d.m) > currentGen
                || (genValue(d.m) === currentGen && dictRank(d) > dictRank(S.dict));
            if (!newer) { debug('词库已是最新', currentGen); return; }
            S.dict = d;
            S.cache.clear();
            S.regexCache.clear();
            buildContext(pickPageType());
            sweep(true);
            translateTitle();
            saveCache(d);
            refreshMenus();
            debug('词库已更新', genValue(d.m));
            GM.notify('词库已更新到 ' + (d.m.v || genValue(d.m)));
        });
    }

    /* =========================== 菜单 =========================== */

    function registerMenus() {
        S.menuIds.forEach(GM.unmenu);
        S.menuIds = [];
        const add = function (label, fn) {
            const id = GM.menu(label, fn);
            if (id !== null) S.menuIds.push(id);
        };
        add((S.enabled ? '✅ 汉化：开启' : '⛔ 汉化：关闭') + '（点击切换）', function () {
            S.enabled = !S.enabled;
            GM.set('ghc.enabled', S.enabled);
            if (S.enabled) sweep(true);
            registerMenus();
        });
        const v = S.dict.m && S.dict.m.v ? S.dict.m.v : genValue(S.dict.m);
        add('📚 词库 ' + v + '（点击检查更新）', function () {
            GM.notify('正在检查词库更新…');
            syncDict(true);
        });
        add('🔄 重新翻译当前页', function () {
            S.cache.clear();
            sweep(true);
            GM.notify('已重新翻译当前页');
        });
        add((S.collectMissing ? '🟢' : '⚪') + ' 收集未翻译词条：' + (S.collectMissing ? '开' : '关'), function () {
            S.collectMissing = !S.collectMissing;
            GM.set('ghc.collect', S.collectMissing);
            registerMenus();
        });
        add('📤 导出未翻译词条（' + S.missing.size + '）', exportMissing);
        add('🧹 清除词库缓存', function () {
            try { GM.set('ghc.cache', ''); } catch (e) { /* 忽略 */ }
            GM.notify('已清除词库缓存，刷新后生效。');
        });
    }

    function refreshMenus() {
        try { registerMenus(); } catch (e) { /* 忽略 */ }
    }

    /* =========================== 启动 =========================== */

    function setLang() {
        const root = document.documentElement;
        if (!root) return;
        if (root.lang !== CFG.LANG) root.lang = CFG.LANG;
        if (!S.langObserver && typeof MutationObserver === 'function') {
            S.langObserver = new MutationObserver(function () {
                if (/^en\b/i.test(root.lang)) root.lang = CFG.LANG;
            });
            try { S.langObserver.observe(root, { attributeFilter: ['lang'] }); } catch (e) { /* 忽略 */ }
        }
    }

    function boot() {
        if (S.booted || !document.documentElement) return;
        S.booted = true;
        try {
            CFG.DEBUG = /[?&]ghc_debug=1/.test(location.search) || GM.get('ghc.debug', false) === true;
        } catch (e) { /* 忽略 */ }
        setLang();
        if (CFG.DEBUG) {
            window.__GHC__ = {
                get state() { return S; },
                translate: translate,
                traverse: traverse,
                sweep: sweep,
                lookup: lookup
            };
        }

        const picked = pickDict();
        if (!picked) {
            console.warn('[GHC] 未找到可用词库（内联/require 均缺失），汉化未启用。');
            return;
        }
        S.dict = picked.d;
        S.enabled = GM.get('ghc.enabled', true) !== false;
        try {
            document.documentElement.setAttribute('data-ghc-version', META && META.v ? META.v : 'dev');
            console.info('[GHC] v' + (META && META.v ? META.v : 'dev')
                + ' 已启动；词库 ' + (S.dict.m.v || '') + ' (' + S.dict.m.g + ')，来源 ' + picked.src);
        } catch (e) { /* 忽略 */ }
        S.collectMissing = GM.get('ghc.collect', false) === true;
        try {
            const saved = GM.get('ghc.missing', '');
            if (typeof saved === 'string' && saved) {
                JSON.parse(saved).forEach(function (row) {
                    if (row && typeof row.t === 'string') S.missing.set(row.t, row);
                });
            }
        } catch (e) { /* 忽略 */ }

        buildContext(pickPageType());
        ensureObserver();
        hookEvents();
        registerMenus();
        GM.style('.ghc-desc-btn{font-size:12px;color:#0969da;cursor:pointer;margin-left:6px;user-select:none}');

        S.lastUrl = location.href;
        translateTitle();
        if (document.body) sweep(true);

        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', function () {
                setLang();
                buildContext(pickPageType());
                ensureObserver();
                sweep(true);
                translateTitle();
            }, { once: true });
        }
        window.addEventListener('load', function () {
            setLang();
            buildContext(pickPageType());
            ensureObserver();
            sweep(true);
            translateTitle();
            if (!S.missing.size) {
                try {
                    const saved = JSON.parse(GM.get('ghc.missing', '[]'));
                    if (Array.isArray(saved)) saved.forEach(function (r) { if (r && r.t) S.missing.set(r.t, r); });
                } catch (e) { /* 忽略 */ }
            }
        }, { once: true });

        // 页面隐藏时保存收集结果
        window.addEventListener('pagehide', saveMissing);
        document.addEventListener('visibilitychange', function () {
            if (document.visibilityState === 'hidden') saveMissing();
        });

        // 词库在线更新（不阻塞首屏）
        const startSync = function () { syncDict(false); };
        if (typeof window.requestIdleCallback === 'function') {
            window.requestIdleCallback(startSync, { timeout: 4000 });
        } else {
            window.setTimeout(startSync, 1500);
        }
    }

    function safeBoot() {
        try { boot(); } catch (e) { console.error('[GHC] 启动失败', e); }
    }

    // document-start 时 documentElement 可能还不存在；等它出现再启动
    if (document.documentElement) {
        safeBoot();
    } else {
        const bootObserver = new MutationObserver(function () {
            if (document.documentElement) {
                bootObserver.disconnect();
                safeBoot();
            }
        });
        bootObserver.observe(document, { childList: true });
        document.addEventListener('readystatechange', function () {
            if (document.documentElement && !S.booted) {
                bootObserver.disconnect();
                safeBoot();
            }
        });
    }
})(window, document);
