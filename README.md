# 잼당 번역 봇

LINE 그룹 채팅에서 **한국어 ↔ 중국어**를 대화 흐름에 맞게 번역해 주는 봇이에요.
파파고처럼 문장만 기계적으로 옮기지 않고, Claude(AI)가 최근 대화 30개를 같이 보고 말투·줄임말·생략된 주어까지 살려서 번역해요.

- 한 사람이 연달아 보낸 메시지는 2초 정도 모았다가 **말풍선 하나로** 번역해요.
- 두 사람 말이 섞였거나, 번역하는 사이에 새 메시지가 오면 **원문을 인용**해서 어떤 말의 번역인지 보이게 해요.
- 이모지만 있는 메시지처럼 번역할 필요가 없는 건 건너뛰어요.
- 보내기 취소한 메시지는 (아직 번역 전이면) 번역하지 않아요.
- 오해하기 쉬운 표현에만 가끔 `💡` 짧은 설명을 붙여요.

## 명령어 (채팅방에 입력)

| 기능 | 한국어 | 중국어 | 영어 |
|---|---|---|---|
| 번역 잠깐 끄기 | `/끄기` | `/关闭` | `/off` |
| 다시 켜기 | `/켜기` | `/开启` | `/on` |
| 사용법 보기 | `/도움말` | `/帮助` | `/help` |

## 설치하기

준비물은 3개예요. 전부 PC 브라우저에서 하는 게 편해요.

1. **LINE 공식 계정**: 봇 계정 (무료)
2. **Claude API 키**: 번역하는 AI (쓴 만큼 과금)
3. **Cloudflare 계정**: 봇이 돌아가는 서버 (무료 플랜으로 충분)

> ⚠️ LINE 토큰과 Claude API 키는 비밀번호나 마찬가지예요. 채팅이나 GitHub에 붙여넣지 말고, 아래에 적힌 설정 화면에만 넣으세요.

### 1단계: LINE 공식 계정 만들기

1. [LINE Official Account Manager](https://manager.line.biz)에 내 LINE 계정으로 로그인 → **LINE 공식 계정 만들기**
2. 만든 계정 → 오른쪽 위 **설정** → **Messaging API** → **Messaging API 사용** (프로바이더 이름은 아무거나)
3. **설정 → 응답 설정**: **웹훅 켜기**, **자동 응답 메시지 끄기**, **인사 메시지 끄기**
4. **설정 → 계정 설정**: **그룹·여러 명 채팅 참여 허용** 켜기
5. [LINE Developers 콘솔](https://developers.line.biz/console)에서 방금 만든 채널을 열고 두 값을 메모장에 적어두기
   - **Basic settings** 탭 → **Channel secret**
   - **Messaging API** 탭 맨 아래 → **Channel access token (long-lived)** → **Issue**

### 2단계: Claude API 키 만들기

1. [Claude Console](https://platform.claude.com)에 가입하고 로그인 (claude.ai 계정과는 결제가 따로예요)
2. **Billing**에서 크레딧 충전 (최소 금액부터 시작하면 돼요)
   - claude.ai Max·Team 요금제를 쓰고 있다면 매달 API 크레딧이 포함돼 있을 수 있어요. claude.ai **설정 → 결제**에서 확인해 보세요.
3. [API Keys](https://platform.claude.com/keys/api-keys) → **Create Key** → 나온 키(`sk-ant-...`)를 메모장에 적어두기

### 3단계: Cloudflare에 봇 올리기

1. [Cloudflare](https://dash.cloudflare.com/sign-up)에 가입 (무료 플랜)
2. **Workers & Pages** → **Create application** → **GitHub** 선택 → GitHub 로그인 후 `jamdang` 저장소 선택
3. 프로젝트 이름은 반드시 **`jamdang`** 그대로 두고 (다르면 배포가 실패해요) → **Save and Deploy**
   - 처음이면 `workers.dev` 하위 도메인 이름을 정하라고 나와요. 아무 이름이나 정하면 돼요.
4. 배포가 끝나면 Worker 화면 → **Settings** → **Variables and Secrets** → **Add**를 눌러 아래 3개를 **Secret** 종류로 추가

   | 이름 (그대로 입력) | 값 |
   |---|---|
   | `LINE_CHANNEL_SECRET` | 1단계의 Channel secret |
   | `LINE_CHANNEL_ACCESS_TOKEN` | 1단계의 Channel access token |
   | `ANTHROPIC_API_KEY` | 2단계의 Claude API 키 |

5. Worker 주소를 복사해요. `https://jamdang.(내 하위도메인).workers.dev` 같은 모양이에요.
   브라우저로 열었을 때 `jamdang translator is running`이 나오면 정상이에요.

### 4단계: LINE에 봇 주소 연결하기

1. LINE Official Account Manager → **설정 → Messaging API** → **Webhook URL**에
   `https://jamdang.(내 하위도메인).workers.dev/webhook` 입력 → **저장**
   (주소 끝에 `/webhook`을 꼭 붙이세요)
2. LINE Developers 콘솔 → **Messaging API** 탭 → Webhook URL 옆 **Verify** → **Success**가 나오면 성공
3. 같은 곳의 **Use webhook**이 켜져 있는지 확인

### 5단계: 채팅방에 초대하기

1. LINE Developers 콘솔 **Messaging API** 탭의 QR 코드로 봇을 친구 추가
2. 친구와 있는 **그룹 채팅**에 봇 초대 (1:1 채팅방에는 봇을 넣을 수 없어요)
3. **파파고 봇은 방에서 내보내기**. 둘 다 있으면 번역이 두 번씩 나와요.
4. 봇이 들어오면 인사말이 나와요. 아무 말이나 보내보세요!

## 나만 쓰기 (주인 잠금)

봇 ID나 QR을 아는 사람은 누구나 봇을 친구 추가할 수 있어서, 그대로 두면 남이 내 Claude 크레딧으로 번역을 쓸 수 있어요. 주인 잠금을 켜면 **내가 있는 채팅방에서만** 번역해요.

1. [LINE Developers 콘솔](https://developers.line.biz/console) → 채널 → **Basic settings** 탭 맨 아래 **Your user ID** (`U`로 시작하는 긴 값) 복사
2. Cloudflare → `jamdang` → **Settings** → **Variables and Secrets** → **Add** → 종류 **Secret**
   - 이름: `OWNER_USER_IDS`, 값: 복사한 user ID (여러 명이면 쉼표로 구분)
3. **Deploy**

켜면 이렇게 동작해요.

- 1:1 채팅: 나만 쓸 수 있어요. 다른 사람이 말을 걸면 무시해요.
- 그룹 초대: 봇이 들어가면서 그 방에 내가 있는지 확인해요. 있으면 인사하고 번역을 시작하고, 확인이 안 되면 인사도 번역도 없이 조용히 있어요.
- 조용히 있는 방에서는 내가 메시지를 한 번 보내면 그때부터 번역해요.
- `OWNER_USER_IDS`를 안 넣으면 잠금이 꺼진 상태(누구나 사용)예요.

## 설정 바꾸기

GitHub에서 `wrangler.jsonc` 파일을 열고 연필(✏️) 버튼으로 수정한 뒤 **Commit changes**를 누르면, Cloudflare가 알아서 다시 배포해요.

| 설정 | 기본값 | 설명 |
|---|---|---|
| `CLAUDE_MODEL` | `claude-haiku-5-5` | 번역 모델. 번역이 아쉬우면 `claude-sonnet-5-5`나 `claude-opus-5-5`로 바꾸세요 (더 비싸요) |
| `CLAUDE_EFFORT` | `low` | `low` / `medium` / `high`. 높을수록 신중하지만 느리고 비싸요 |
| `BATCH_DELAY_MS` | `2000` | 마지막 메시지 후 이만큼(밀리초) 조용하면 번역해요 |
| `BATCH_MAX_WAIT_MS` | `6000` | 메시지가 계속 와도 첫 메시지 후 이 시간이 지나면 번역해요 |
| `HISTORY_SIZE` | `30` | 번역할 때 참고하는 최근 메시지 수 |
| `SHOW_NOTES` | `true` | `false`로 하면 `💡` 설명을 안 붙여요 |
| `PUSH_FALLBACK` | `true` | 답장이 실패하면 푸시 메시지로 대신 보내요 (푸시는 LINE 무료 메시지 한도에 포함) |

## 비용

- **Cloudflare, LINE**: 개인 채팅 정도면 무료 범위 안이에요. 봇의 답장(reply)은 LINE 무료 한도와 상관없어요.
- **Claude API**: 쓴 만큼 나가요. 메시지 1,000개에 대략 기본 모델(Haiku)은 몇백 원, Opus는 1만 원대예요. 대화 길이에 따라 달라요. 실제 사용량은 Claude Console의 **Usage**에서 볼 수 있어요.

## 알아두면 좋은 점

- 봇 번역은 따로 말풍선으로 올라와요. LINE은 봇이 남의 메시지 밑에 글을 붙이게 해주지 않아서예요.
- 이미 번역된 메시지를 보내기 취소해도, 봇이 보낸 번역은 남아요.
- 메시지를 수정해도 번역은 다시 하지 않아요.
- PC용 LINE으로 보낸 메시지는 LINE이 보낸 사람을 알려주지 않아서, 번역 참고용 이름이 `?`로 들어가요. 번역은 그대로 돼요.
- 대화 내용은 번역을 위해 Claude API로 보내지고, 최근 30개만 Cloudflare에 저장돼요. 봇을 방에서 내보내면 그 방의 기록은 지워져요.

## 문제가 생기면

| 증상 | 확인할 것 |
|---|---|
| Verify가 실패해요 | Webhook URL 끝에 `/webhook`을 붙였는지, Cloudflare에 Secret 3개를 정확한 이름으로 넣었는지 |
| 봇이 아무 말도 안 해요 | LINE 응답 설정에서 웹훅이 켜져 있는지, 봇이 그룹에 들어와 있는지, `/끄기` 상태는 아닌지 |
| `⚠️ 번역 실패`가 떠요 | Claude Console에 크레딧이 남아 있는지, API 키가 맞는지 |
| 자세한 원인을 보고 싶어요 | Cloudflare → Worker → **Logs** |

## 개발자용

```bash
npm install
npm test          # 단위 테스트
npm run typecheck # 타입 검사
npx wrangler dev  # 로컬 실행 (.dev.vars.example 참고)
```

구조: `src/index.ts`(웹훅 수신·서명 검증) → `src/chat-room.ts`(채팅방마다 하나인 Durable Object: 메시지 모으기, 대화 기록, 답장) → `src/translator.ts`(Claude 호출과 번역 지침)
