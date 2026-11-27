\# 미니 게임 기획서



\## GD-CUR 재화

\- GD-CUR-01 재화는 골드와 젬 두 종류. 시작 시 골드 10,000, 젬 3,000

\- GD-CUR-02 재화는 음수가 될 수 없다. 부족하면 행동을 거부하고 에러 코드 INSUFFICIENT\_GOLD / INSUFFICIENT\_GEMS를 반환한다

\- GD-CUR-03 최대 보유량: 골드 99,999,999, 젬 999,999

\- GD-CUR-04 실패한 행동(에러)에서는 재화, 인벤토리, 천장 카운터가 하나도 바뀌지 않는다

\- GD-CUR-05 요청은 도착한 순서대로 하나씩 처리한다. 같은 요청이 동시에 여러 번 들어와도 재화는 요청마다 정확히 한 번만 차감되고, 뒤 요청은 앞 요청의 결과가 반영된 상태에서 처리된다



\## GD-GACHA 가챠

\- GD-GACHA-01 1회 뽑기 젬 100, 10연 뽑기 젬 900

\- GD-GACHA-02 등급 기본 확률: S 1%, A 9%, B 30%, C 60%. 확률 안내 화면에는 기본 확률과 함께 "80회 천장 포함 시 실제 S 획득 확률 약 1.8%"를 표기한다

\- GD-GACHA-03 10연 보장: 10개 중 A 이상이 최소 1개. 없으면 10번째를 A로 바꾼다. 천장으로 S가 나온 10연은 이미 보장을 채운 것이므로 바꾸지 않는다

\- GD-GACHA-04 천장: S 없이 79회 연속이면 80회째는 S 확정. S를 얻으면 천장 카운터는 0. 10연도 1회씩 센다. 10연 도중 80회째에 도달하면 그 자리가 S로 확정되고, 카운터는 즉시 0이 되어 다음 자리부터 다시 센다

\- GD-GACHA-05 화면에 "천장까지 남은 횟수: N"을 표시한다. N = 80 - 현재 천장 카운터

\- GD-GACHA-06 뽑기 결과는 서버에서 결정한다



\## GD-INV 인벤토리

\- GD-INV-01 최대 50칸, 아이템 1개당 1칸

\- GD-INV-02 남은 칸이 뽑기 수보다 적으면 뽑기를 거부(INVENTORY\_FULL)한다

\- GD-INV-03 판매 가격: C 100, B 300, A 1,000, S 5,000 골드. 판매하면 칸이 비워진다

\- GD-INV-04 강화 단계는 판매 가격에 영향을 주지 않는다

\- GD-INV-05 판매 후 골드가 최대 보유량을 넘으면 판매를 거부(GOLD\_CAP)한다



\## GD-ENH 강화

\- GD-ENH-01 강화 단계는 +0 \~ +10. +10은 더 강화할 수 없다(MAX\_LEVEL)

\- GD-ENH-02 비용: 골드 1,000 × (현재 단계 + 1). 성공·실패와 관계없이 차감

\- GD-ENH-03 성공 확률(현재 단계 기준): +0 95%, +1 90%, +2 85%, +3 75%, +4 65%, +5 55%, +6 45%, +7 35%, +8 25%, +9 15%

\- GD-ENH-04 실패 시: 현재 +6 이하면 단계 유지, +7 이상이면 1단계 하락



\## GD-API 서버 API

\- GD-API-01 GET /api/state: {gold, gems, pity, inventory: \[{id, grade, level}]}. pity는 현재 천장 카운터

\- GD-API-02 POST /api/gacha {count: 1 | 10}. 그 외 값은 INVALID\_COUNT

\- GD-API-03 POST /api/enhance {itemId}, POST /api/sell {itemId}. 없는 itemId는 ITEM\_NOT\_FOUND

\- GD-API-04 에러는 HTTP 400과 {error: "코드"} 형식

\- GD-API-05 성공 응답은 HTTP 200과 {result, state} 형식. state는 GET /api/state와 같다

&#x20; - 뽑기: result.items = \[{id, grade}] (뽑은 순서대로)

&#x20; - 강화: result.success = true/false, result.level = 강화 후 단계

&#x20; - 판매: result.gold = 받은 골드



\## GD-GM QA용 GM API (테스트 모드에서만)

\- GD-GM-01 POST /api/gm/reset: 시작 상태로 초기화 (재화 초기값, 인벤토리 비움, 천장 카운터 0, 시드 해제)

\- GD-GM-02 POST /api/gm/give {gold, gems}: 재화 지급. 최대 보유량을 넘는 부분은 최대치로 맞추고 에러는 내지 않는다

\- GD-GM-03 POST /api/gm/seed {seed}: 난수 고정. 같은 시드면 같은 결과. reset하거나 새 시드를 줄 때까지 유지

\- GD-GM-04 POST /api/gm/set-pity {count}: 천장 카운터 설정 (0\~79)

\- GD-GM-05 환경변수 GM\_ENABLED=true일 때만 동작. 아니면 404



\## GD-UI 화면

\- GD-UI-01 상단에 골드, 젬, "천장까지 남은 횟수" 표시

\- GD-UI-02 뽑기(1회/10연), 결과, 인벤토리, 강화, 확률 안내 화면

\- GD-UI-03 모든 버튼과 표시 요소에 data-test 속성

\- GD-UI-04 에러는 아래 문구로 화면에 표시한다



| 에러 코드 | 화면 문구 |

| --- | --- |

| INSUFFICIENT\_GOLD | 골드가 부족합니다 |

| INSUFFICIENT\_GEMS | 젬이 부족합니다 |

| INVENTORY\_FULL | 인벤토리가 가득 찼습니다 |

| INVALID\_COUNT | 잘못된 뽑기 횟수입니다 |

| ITEM\_NOT\_FOUND | 아이템을 찾을 수 없습니다 |

| MAX\_LEVEL | 최대 강화 단계입니다 |

| GOLD\_CAP | 보유 골드 한도를 넘어 판매할 수 없습니다 |

| INVALID\_VALUE | 잘못된 값입니다 |



## 결정 사항 (2026-11-24, 빌드 이후 확정)

- D-01 (Q1) 에러가 겹치면 입력 형식(INVALID_COUNT, ITEM_NOT_FOUND) → 아이템·인벤 상태(MAX_LEVEL, INVENTORY_FULL) → 재화(INSUFFICIENT_GEMS, INSUFFICIENT_GOLD, GOLD_CAP) 순서로 하나만 반환

- D-02 (Q2) count가 숫자 1이나 10이 아니면 문자열·누락 포함 INVALID_COUNT. itemId가 없거나 형식이 틀리면 ITEM_NOT_FOUND

- D-03 (Q3) 요청의 정의되지 않은 필드는 무시

- D-04 (Q4) give에 음수나 숫자가 아닌 값은 HTTP 400 INVALID_VALUE, 재화 변화 없음. 생략한 필드는 0

- D-05 (Q5) seed는 0 이상 정수, 아니면 INVALID_VALUE. reset하면 아이템 id도 1부터 다시 시작하고, 같은 시드면 id까지 같다

- D-06 (Q6) set-pity가 0~79 정수가 아니면 HTTP 400 INVALID_VALUE, pity 유지

- D-07 (Q7) GM_ENABLED는 소문자 "true"일 때만 켜짐. GM이 꺼져도 일반 API는 정상

- D-08 (Q8) 화면 숫자는 천 단위 쉼표

- D-09 (Q9) 에러 문구는 다음 행동 때 갱신, 성공하면 사라짐. 약 3초 뒤 자동으로 사라져도 된다 (빌드 후 추가한 결정)
  - 해석 (6단계 탐색 후 기획 판단(2026-11-27), 빌드 후 결정. 계기: 탐색 질문 Q-CH08-1): "약 3초 뒤 자동으로 사라져도 된다"는 아무 행동이 없을 때의 규칙이다. "성공하면 사라짐"은 그대로 적용되므로, 성공한 행동 뒤에는 3초가 지나지 않았어도 문구가 사라져야 한다

- D-10 (Q10) give는 최대치로 맞추고 판매는 GOLD_CAP으로 거부하는 차이는 의도된 것

- D-11 (Q11) inventory는 획득 순서(id 오름차순)

- D-12 (Q12) 요청 처리 중에는 해당 버튼을 비활성화하고 응답 후 다시 활성화
  - 해석 (6단계 탐색 후 기획 판단(2026-11-27), 빌드 후 결정. 계기: 독립 검토 R-03): "해당 버튼"은 사용자가 누른 버튼이다. 뽑기(1회·10연)·판매·강화 버튼 모두에 적용된다
- D-13 서버 데이터는 메모리에만 저장하며, 서버를 다시 켜면 시작 상태로 초기화된다.
- D-14 뽑기 결과는 뽑기 패널 안에, 강화 버튼은 인벤토리 아이템마다 있어도 된다(별도 화면 아님). 빌드 후 추가한 결정.

