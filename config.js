// 밑줄 – 서버(Supabase) 연결 정보
// 여기에 적어 두면 누구나 설정 화면에서 바로 가입하고 로그인할 수 있습니다. (채우는 법: node tools/set-supabase.js --help)
// 공개 키(sb_publishable_… 또는 anon)는 공개되어도 되는 키입니다 — 데이터는 로그인한 본인만 읽고 씁니다(RLS).
// 비밀 키(sb_secret_… 또는 service_role)는 절대 여기에 넣지 마세요.
globalThis.MITJUL_CONFIG = {
  supabaseUrl: "https://httxphoykvbtouvjsuoz.supabase.co",
  supabaseKey: "sb_publishable_anfapHQSLjveOW6Oh8qg3w_-bX9wwdp",
  appUrl: "https://bluemuple.github.io/mitjul/",     // 웹 앱을 올려 둔 주소 (예: https://이름.github.io/mitjul/) — 확인 메일의 링크가 여기로 돌아옵니다
  contact: "",    // 개인정보 안내에 적을 운영자 연락처 (비워 두어도 됩니다)
};
