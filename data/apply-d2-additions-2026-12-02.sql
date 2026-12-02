-- One-time audited master additions for Sonoma State University (173) and SNHU (174) (2026-12-02).
-- UNC Pembroke excluded because its men's soccer program was discontinued after the 2017 season.
-- Does not modify any existing universities or contact history.
BEGIN;

LOCK TABLE public.recruiting_universities IN SHARE ROW EXCLUSIVE MODE;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.recruiting_universities WHERE id BETWEEN 173 AND 174) THEN
    RAISE EXCEPTION 'Reserved school IDs (173..174) are occupied; re-audit before writing';
  END IF;
END $$;

INSERT INTO public.recruiting_universities (
  id,
  name,
  region_code,
  division,
  conference,
  latitude,
  longitude,
  head_coach_name,
  head_coach_email,
  assistant_coach_name,
  assistant_coach_email,
  facility_url,
  roster_url,
  instagram_url,
  description,
  instagram_verified,
  staff_status,
  staff_status_label,
  is_test,
  is_active
)
SELECT
  id,
  name,
  region_code,
  division,
  conference,
  latitude,
  longitude,
  head_coach_name,
  head_coach_email,
  assistant_coach_name,
  assistant_coach_email,
  facility_url,
  roster_url,
  instagram_url,
  description,
  instagram_verified,
  staff_status,
  staff_status_label,
  is_test,
  is_active
FROM jsonb_populate_recordset(
  NULL::public.recruiting_universities,
  $school_data$[
    {
      "id": 173,
      "name": "Sonoma State University",
      "region_code": "ca",
      "division": "NCAA D2",
      "conference": "CCAA",
      "latitude": 38.3396,
      "longitude": -122.6742,
      "head_coach_name": "Head Coach — Open Search (Fall 2027)",
      "head_coach_email": null,
      "assistant_coach_name": "Assistant Coach — TBD (Fall 2027)",
      "assistant_coach_email": null,
      "facility_url": "https://sonomaseawolves.com/facilities",
      "roster_url": "https://sonomaseawolves.com/sports/mens-soccer",
      "instagram_url": "https://www.instagram.com/sonomaseawolves/",
      "description": "【2027年秋復活・新HC公募中（発表次第最優先アプローチ）】2024–25後に休止していた運動部が2027年秋よりCCAAへ復帰予定。既存ロスターゼロからの新規編成となるため、編入即戦力のWide Player（FB/WB/LM）として出場機会の優位性が極めて高い。前HC逝去に伴い新HC公募中のため一括送信対象外。",
      "instagram_verified": true,
      "staff_status": "review",
      "staff_status_label": "2026-12-02 確認｜2027年秋復活・新HC公募中（発表次第最優先アプローチ／一括送信対象外）",
      "is_test": false,
      "is_active": true
    },
    {
      "id": 174,
      "name": "Southern New Hampshire University (SNHU)",
      "region_code": "east",
      "division": "NCAA D2",
      "conference": "NE10",
      "latitude": 43.0414,
      "longitude": -71.4533,
      "head_coach_name": "Josh Taylor",
      "head_coach_email": "joshua.taylor@snhu.edu",
      "assistant_coach_name": "Alex Satrustegui",
      "assistant_coach_email": "a.satrustegui@snhu.edu",
      "facility_url": "https://snhupenmen.com/facilities",
      "roster_url": "https://snhupenmen.com/sports/mens-soccer/roster/2026",
      "instagram_url": "https://www.instagram.com/snhumenssoccer/",
      "description": "【2026戦績】14勝1敗5分（NE10 6勝1敗2分）・NE10優勝＆NCAA D2 3回戦進出の強豪／【卒業見込み参考】計16名（DF3・MF9・FW2・GK2／総35名）／【戦術・特徴】スペイン・南米勢を含む国際色豊かな技術型強豪。最上級生がDF3名・MF9名（All-NE10/All-Region主力多数）と大量卒業見込みで、Wide Player（FB/WB/LM）の補強余地大。私立D2ながら定価が極めて低い。",
      "instagram_verified": true,
      "staff_status": "verified",
      "staff_status_label": "2026-12-02 公式HC/AC連絡先確認",
      "is_test": false,
      "is_active": true
    }
  ]$school_data$::jsonb
);

INSERT INTO public.recruiting_contacts (
  owner_user_id,
  university_id,
  coach_role,
  coach_key,
  coach_name,
  coach_email,
  contact_status,
  contact_count,
  follow_up_count,
  auto_follow_up_enabled,
  interest_level,
  next_action
)
VALUES
  ('47e7c1a9-a806-4f65-b5ed-2b9b124ef337'::uuid, 173, 'head_coach', 'head_coach:name:sonoma state open search 2027', 'Head Coach — Open Search (Fall 2027)', null, 'not_contacted', 0, 0, false, 'unknown', '2027年秋復活・新HC公募中（発表次第最優先アプローチ／一括送信対象外）'),
  ('47e7c1a9-a806-4f65-b5ed-2b9b124ef337'::uuid, 173, 'assistant_coach', 'assistant_coach:name:sonoma state tbd 2027', 'Assistant Coach — TBD (Fall 2027)', null, 'not_contacted', 0, 0, false, 'unknown', '2027年秋復活・新HC/AC就任発表待ち（一括送信対象外）'),
  ('47e7c1a9-a806-4f65-b5ed-2b9b124ef337'::uuid, 174, 'head_coach', 'head_coach:email:joshua.taylor@snhu.edu', 'Josh Taylor', 'joshua.taylor@snhu.edu', 'not_contacted', 0, 0, true, 'unknown', null),
  ('47e7c1a9-a806-4f65-b5ed-2b9b124ef337'::uuid, 174, 'assistant_coach', 'assistant_coach:email:a.satrustegui@snhu.edu', 'Alex Satrustegui', 'a.satrustegui@snhu.edu', 'not_contacted', 0, 0, true, 'unknown', null);

COMMIT;
