# K-AEO · 검색노출 10초 무료 진단기 & 처방팩 자동생성기

- **Frontend (`index.html`)**: 10초 무료 K-AEO · 네이버(Yeti/RSS) · 구글 진단 웹앱 (Dark/Light, KO/EN 1,350원/$ 고정환산, 업종별 프리셋 및 실시간 진단)
- **Serverless API (`api/audit.js`)**: 대상 도메인의 홈페이지 · `/robots.txt` · `/llms.txt` · `/.well-known/ai.txt` · `/ai/summary.json` · `/sitemap.xml` · `/feed/` 병렬 실측 및 100점 만점 스코어링
- **Payment Webhook (`api/webhook-latpeed.js`)**: 래피드(`Latpeed`) 결제 완료 웹훅 수신 핸들러
