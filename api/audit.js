// Vercel Serverless Function: /api/audit.js
// Real-time 10-second K-AEO (ChatGPT · Gemini · Perplexity · Claude) + Naver Search Advisor + Google SEO Scanner
// Zero external paid API dependencies ($0 marginal cost)

const AI_BOTS = [
  { ua: 'GPTBot', label: 'ChatGPT (GPTBot)' },
  { ua: 'ChatGPT-User', label: 'ChatGPT 실시간 검색' },
  { ua: 'ClaudeBot', label: 'Claude (ClaudeBot)' },
  { ua: 'PerplexityBot', label: 'Perplexity AI' },
  { ua: 'Google-Extended', label: 'Google Gemini / AI 요약' },
  { ua: 'Yeti', label: '네이버 검색로봇 (Yeti)' },
];

function isPrivateOrBlockedHost(hostname) {
  const h = (hostname || '').toLowerCase().trim();
  if (!h || h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal')) return true;
  if (/^(127\.|10\.|192\.168\.|169\.254\.|0\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h)) return true;
  if (h === '::1' || h.startsWith('fc') || h.startsWith('fd') || h.startsWith('fe80')) return true;
  return false;
}

function normalizeTargetUrl(raw) {
  let s = String(raw || '').trim();
  if (!s) throw new Error('도메인 주소를 입력해 주세요.');
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
  const u = new URL(s);
  if (!['http:', 'https:'].includes(u.protocol)) throw new Error('http 또는 https 주소만 진단할 수 있습니다.');
  if (isPrivateOrBlockedHost(u.hostname) || !u.hostname.includes('.')) {
    throw new Error('유효한 공개 도메인 주소를 입력해 주세요.');
  }
  return u;
}

async function safeFetch(url, timeoutMs = 5500) {
  const t0 = Date.now();
  try {
    const res = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; K-AEOScanner/1.0; +https://b2businessdata.com)',
        'Accept': 'text/html,application/xhtml+xml,application/xml,text/plain,application/json;q=0.9,*/*;q=0.8',
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
    const text = await res.text();
    return {
      ok: res.status >= 200 && res.status < 400,
      status: res.status,
      finalUrl: res.url || url,
      ms: Date.now() - t0,
      headers: Object.fromEntries(res.headers.entries()),
      text: text.slice(0, 250000),
    };
  } catch (err) {
    return { ok: false, status: 0, finalUrl: url, ms: Date.now() - t0, headers: {}, text: '', error: err.message };
  }
}

function parseRobotsRules(robotsText) {
  const lines = (robotsText || '').split(/\r?\n/);
  const groups = {};
  let currentAgents = [];
  for (const rawLine of lines) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!line) continue;
    const [kRaw, ...vParts] = line.split(':');
    if (!vParts.length) continue;
    const k = kRaw.trim().toLowerCase();
    const v = vParts.join(':').trim();
    if (k === 'user-agent') {
      const ua = v.toLowerCase();
      if (!groups[ua]) groups[ua] = { allow: [], disallow: [] };
      currentAgents = [ua];
    } else if (k === 'allow' && currentAgents.length) {
      currentAgents.forEach((a) => groups[a].allow.push(v));
    } else if (k === 'disallow' && currentAgents.length) {
      currentAgents.forEach((a) => groups[a].disallow.push(v));
    }
  }

  function isBotBlocked(botUa) {
    const key = botUa.toLowerCase();
    const specific = groups[key];
    const wildcard = groups['*'];
    const target = specific || wildcard;
    if (!target) return false;
    return target.disallow.includes('/') && !target.allow.includes('/');
  }

  return AI_BOTS.map((b) => ({
    ua: b.ua,
    label: b.label,
    blocked: isBotBlocked(b.ua),
    explicitRule: Boolean(groups[b.ua.toLowerCase()]),
  }));
}

function detectIndustry(title, desc, bodyText) {
  const blob = `${title} ${desc} ${bodyText.slice(0, 4000)}`.toLowerCase();
  if (/병원|의원|치과|피부과|성형외과|한의원|클리닉|임플란트|진료|수술/.test(blob)) {
    return { code: 'clinic', label: '병·의원 / 헬스케어', schemaType: 'MedicalClinic' };
  }
  if (/변호사|법무법인|로펌|세무사|세무법인|회계사|노무사|변리사|법률사무소/.test(blob)) {
    return { code: 'legal_tax', label: '법무·세무·전문자격사', schemaType: 'ProfessionalService' };
  }
  if (/장바구니|쇼핑몰|스토어|구매하기|배송안내|무료배송|할인|카트|결제/.test(blob)) {
    return { code: 'ecommerce', label: '자사몰 / 이커머스', schemaType: 'OnlineStore' };
  }
  if (/학원|교육|강의|코칭|클래스|커리큘럼|수강/.test(blob)) {
    return { code: 'education', label: '교육 / 클래스', schemaType: 'EducationalOrganization' };
  }
  return { code: 'b2b_general', label: '기업 / 브랜드 웹사이트', schemaType: 'Organization' };
}

function analyzeSite({ targetUrl, home, robots, llms, aiTxt, aiSummary, sitemapIdx, sitemapXml, feed }) {
  const html = home.text || '';
  const origin = `${targetUrl.protocol}//${targetUrl.host}`;

  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? titleMatch[1].replace(/\s+/g, ' ').trim() : '';
  const descMatch = html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i)
    || html.match(/<meta[^>]+content=["']([^"']*)["'][^>]+name=["']description["']/i);
  const description = descMatch ? descMatch[1].trim() : '';
  const canonicalMatch = html.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i);
  const hasCanonical = Boolean(canonicalMatch);
  const hasOg = /property=["']og:title["']/i.test(html) && /property=["']og:description["']/i.test(html);
  const isHttps = (home.finalUrl || origin).startsWith('https://');
  const hasNaverVerify = /name=["']naver-site-verification["']/i.test(html);

  const ldMatches = [...html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
  const schemaTypes = new Set();
  for (const m of ldMatches) {
    try {
      const parsed = JSON.parse(m[1].trim());
      const walk = (node) => {
        if (!node || typeof node !== 'object') return;
        if (Array.isArray(node)) return node.forEach(walk);
        if (node['@type']) {
          (Array.isArray(node['@type']) ? node['@type'] : [node['@type']]).forEach((t) => schemaTypes.add(String(t)));
        }
        if (node['@graph']) walk(node['@graph']);
      };
      walk(parsed);
    } catch (_) {}
  }
  const schemaList = [...schemaTypes];
  const hasFaqSchema = schemaList.some((t) => /FAQPage/i.test(t));
  const hasOrgSchema = schemaList.some((t) => /Organization|LocalBusiness|MedicalClinic|LegalService|ProfessionalService|Store|OnlineStore|Corporation/i.test(t));

  const h1Count = (html.match(/<h1[\s>]/gi) || []).length;
  const h2Matches = [...html.matchAll(/<h2[^>]*>([\s\S]*?)<\/h2>/gi)].map((m) => m[1].replace(/<[^>]+>/g, '').trim()).filter(Boolean);
  const plainBody = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const questionHeadings = h2Matches.filter((h) => /\?|무엇|어떻게|얼마|방법|차이|질문|FAQ|비용|가격/.test(h)).length;

  const botStatuses = parseRobotsRules(robots.ok ? robots.text : '');
  const blockedBots = botStatuses.filter((b) => b.blocked);
  const yetiBlocked = botStatuses.find((b) => b.ua === 'Yeti')?.blocked || false;

  const hasLlmsTxt = llms.ok && llms.text.trim().length > 40 && !/<html/i.test(llms.text.slice(0, 200));
  const llmsHasH1 = hasLlmsTxt && /^#\s+\S+/m.test(llms.text);
  const hasAiTxt = aiTxt.ok && aiTxt.text.trim().length > 20 && !/<html/i.test(aiTxt.text.slice(0, 200));
  const hasAiSummary = aiSummary.ok && aiSummary.text.trim().startsWith('{');

  const hasSitemap = (sitemapIdx.ok && /<sitemap|<urlset/i.test(sitemapIdx.text))
    || (sitemapXml.ok && /<sitemap|<urlset/i.test(sitemapXml.text))
    || (robots.ok && /Sitemap:/i.test(robots.text));
  const hasRss = feed.ok && /<rss|<feed/i.test(feed.text);
  const rssFullText = hasRss && feed.text.length > 4500;

  let sRobots = 20;
  if (!robots.ok) sRobots = 10;
  sRobots -= blockedBots.length * 4;
  if (yetiBlocked) sRobots -= 6;
  sRobots = Math.max(0, Math.min(20, sRobots));

  let sAiFiles = 0;
  if (hasLlmsTxt) sAiFiles += llmsHasH1 ? 12 : 8;
  if (hasAiTxt) sAiFiles += 4;
  if (hasAiSummary) sAiFiles += 4;

  let sSchema = 0;
  if (schemaList.length > 0) sSchema += 6;
  if (hasOrgSchema) sSchema += 7;
  if (hasFaqSchema) sSchema += 7;

  let sMeta = 0;
  if (title.length >= 8 && title.length <= 65) sMeta += 4;
  else if (title.length > 0) sMeta += 2;
  if (description.length >= 40 && description.length <= 170) sMeta += 4;
  else if (description.length > 0) sMeta += 2;
  if (hasCanonical) sMeta += 3;
  if (hasOg) sMeta += 2;
  if (isHttps) sMeta += 2;

  let sNaver = 0;
  if (!yetiBlocked) sNaver += 4;
  if (hasSitemap) sNaver += 4;
  if (hasNaverVerify) sNaver += 3;
  if (rssFullText) sNaver += 4;
  else if (hasRss) sNaver += 2;

  let sContent = 0;
  if (h1Count === 1) sContent += 4;
  else if (h1Count > 1) sContent += 2;
  if (h2Matches.length >= 3) sContent += 3;
  if (questionHeadings >= 1 || plainBody.length >= 1200) sContent += 3;

  const totalScore = Math.max(0, Math.min(100, sRobots + sAiFiles + sSchema + sMeta + sNaver + sContent));
  const industry = detectIndustry(title, description, plainBody);

  const issues = [];
  if (!hasLlmsTxt) {
    issues.push({
      severity: 'HIGH',
      title: 'AI 전용 안내 파일(/llms.txt) 미설치',
      impact: 'ChatGPT·Perplexity·Claude가 사이트 핵심 서비스와 대표 URL을 요약할 때 공식 출처로 인용하지 못하고 누락될 확률이 높습니다.',
    });
  }
  if (!hasFaqSchema || !hasOrgSchema) {
    issues.push({
      severity: 'HIGH',
      title: `${industry.label} 맞춤 JSON-LD 구조화 데이터(${industry.schemaType} · FAQPage) 누락`,
      impact: '구글 AI 개요(AI Overviews)와 제미나이가 업종·가격·진료/서비스 항목을 기계적으로 판독할 수 없습니다.',
    });
  }
  if (blockedBots.length > 0) {
    issues.push({
      severity: 'HIGH',
      title: `robots.txt에서 검색·AI 크롤러 ${blockedBots.length}종 접근 차단됨 (${blockedBots.map((b) => b.ua).join(', ')})`,
      impact: '차단된 AI 엔진에서는 아무리 좋은 글이 있어도 학습·실시간 검색 인용이 원천 불가능합니다.',
    });
  }
  if (!hasSitemap || !rssFullText) {
    issues.push({
      severity: 'MEDIUM',
      title: `네이버 서치어드바이저 수집 신호 미흡 (${!hasSitemap ? '사이트맵 미검출' : 'RSS 본문 요약형/미검출'})`,
      impact: '네이버 웹문서·통합검색 신규 문서 색인 승격 속도가 저하될 수 있습니다.',
    });
  }
  if (!hasAiTxt || !hasAiSummary) {
    issues.push({
      severity: 'MEDIUM',
      title: '차세대 AI 탐색 엔드포인트(/.well-known/ai.txt, /ai/summary.json) 미구축',
      impact: 'AI 에이전트 자동 탐색 표준(GEO Rubric v5) 점수가 감점됩니다.',
    });
  }
  if (!description || !hasCanonical || h1Count !== 1) {
    issues.push({
      severity: 'LOW',
      title: `기본 검색 메타 신호 보완 필요 (${!description ? '메타 설명 누락' : !hasCanonical ? '표준 Canonical 미지정' : `H1 태그 ${h1Count}개`})`,
      impact: '검색 결과 클릭률(CTR) 및 중복 문서 판정에 불리하게 작용합니다.',
    });
  }

  const brandName = (title.split(/[|\-–—:]/)[0] || targetUrl.hostname).trim();
  const previewLlms = [
    `# ${brandName}`,
    `> ${description || `${brandName} 공식 웹사이트 핵심 서비스 및 안내 문서입니다.`}`,
    ``,
    `## 핵심 페이지 안내 (AI 인용 우선순위)`,
    `- [공식 홈페이지](${origin}/): ${industry.label} 대표 안내 및 문의`,
    `... [이하 맞춤 섹션·정책·FAQ 구조 자동 생성분 잠금]`,
  ].join('\n');

  const previewSchema = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': industry.schemaType,
    name: brandName,
    url: origin,
    description: (description || `${brandName} 공식 안내`).slice(0, 90),
    mainEntityOfPage: '[맞춤 FAQPage 10문항 + 업종 필수 속성 잠금]',
  }, null, 2);

  return {
    domain: targetUrl.hostname,
    url: origin,
    checkedAt: new Date().toISOString(),
    responseMs: home.ms,
    httpStatus: home.status,
    industry,
    brandName,
    totalScore,
    grade: totalScore >= 80 ? 'A (우수)' : totalScore >= 60 ? 'B (보통)' : totalScore >= 40 ? 'C (취약)' : 'D (심각 — AI 노출 사각지대)',
    breakdown: {
      robots: { score: sRobots, max: 20, label: 'AI·검색 크롤러 개방도' },
      aiFiles: { score: sAiFiles, max: 20, label: 'llms.txt · AI 탐색 파일' },
      schema: { score: sSchema, max: 20, label: '업종별 Schema 구조화 데이터' },
      meta: { score: sMeta, max: 15, label: '메타·Canonical·보안(HTTPS)' },
      naver: { score: sNaver, max: 15, label: '네이버 Yeti·사이트맵·RSS' },
      content: { score: sContent, max: 10, label: 'AI 인용 친화 본문·헤딩 구조' },
    },
    signals: {
      title,
      description,
      hasCanonical,
      hasOg,
      isHttps,
      hasNaverVerify,
      schemaTypes: schemaList,
      hasLlmsTxt,
      hasAiTxt,
      hasAiSummary,
      hasSitemap,
      hasRss,
      rssFullText,
      h1Count,
      h2Count: h2Matches.length,
      bots: botStatuses,
    },
    issues,
    previews: {
      llmsTxt: previewLlms,
      schemaJsonLd: previewSchema,
    },
  };
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(200).end();

  try {
    const rawUrl = req.method === 'POST' ? (req.body?.url || '') : (req.query?.url || '');
    const targetUrl = normalizeTargetUrl(rawUrl);
    const origin = `${targetUrl.protocol}//${targetUrl.host}`;

    const [home, robots, llms, aiTxt, aiSummary, sitemapIdx, sitemapXml, feed] = await Promise.all([
      safeFetch(targetUrl.href, 6500),
      safeFetch(`${origin}/robots.txt`, 4500),
      safeFetch(`${origin}/llms.txt`, 4500),
      safeFetch(`${origin}/.well-known/ai.txt`, 4000),
      safeFetch(`${origin}/ai/summary.json`, 4000),
      safeFetch(`${origin}/sitemap_index.xml`, 4500),
      safeFetch(`${origin}/sitemap.xml`, 4500),
      safeFetch(`${origin}/feed/`, 4500),
    ]);

    if (!home.ok && home.status === 0) {
      return res.status(422).json({
        ok: false,
        error: `대상 사이트(${targetUrl.hostname})에 연결할 수 없습니다. 도메인 오타 또는 방화벽 설정을 확인해 주세요.`,
      });
    }

    const report = analyzeSite({ targetUrl, home, robots, llms, aiTxt, aiSummary, sitemapIdx, sitemapXml, feed });
    return res.status(200).json({ ok: true, report });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message || '진단 중 오류가 발생했습니다.' });
  }
}
