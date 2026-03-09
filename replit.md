# AI Chroney

## Overview
AI Chroney is a full-stack AI workspace application built with Express.js backend and React frontend. It integrates with Shopify, WooCommerce, and other platforms and includes features like AI chat, voice services, and product management.

## Architecture
- **Frontend**: React 18 + TypeScript + Vite (with Tailwind CSS, Radix UI, shadcn/ui)
- **Backend**: Express.js + TypeScript (tsx for dev, esbuild for production)
- **Database**: PostgreSQL with Drizzle ORM + pgvector extension
- **Build**: Vite for frontend, esbuild for backend bundling

## Project Structure
- `client/` - React frontend (Vite)
- `server/` - Express backend
- `shared/` - Shared types and schema (Drizzle schema in `shared/schema.ts`)
- `dist/` - Build output
- `public/` - Static files (widget scripts, avatars)
- `attached_assets/` - Generated images and assets

## Key Commands
- `npm run dev` - Start development server (port 5000)
- `npm run build` - Build for production
- `npm run start` - Start production server
- `npm run db:push` - Push database schema changes

## Database
- PostgreSQL with pgvector extension enabled
- Schema managed via Drizzle ORM (`shared/schema.ts`)
- Config: `drizzle.config.ts`

## Default Credentials
- Superadmin: username `admin` (password set on first run, change immediately)

## Environment
- `DATABASE_URL` - PostgreSQL connection string
- `COOKIE_SECRET` - Session cookie secret (required in production)
- `ENCRYPTION_KEY` - For secure credential storage (required in production)

## Master AI Settings (Superadmin — Chat APIs)
Superadmins can configure global AI provider keys at `/super-admin/chat-apis`:
- **Primary provider**: OpenAI or Google Gemini, with API key and model selection
- **Fallback provider**: Independently configured — triggered automatically on 401/429/500/503 errors
- **Master override**: When enabled, all business accounts use the master keys instead of their own
- Gemini uses OpenAI-compatible endpoint (`https://generativelanguage.googleapis.com/v1beta/openai/`) so the same OpenAI SDK handles both providers
- All keys stored AES-256-GCM encrypted in the `master_ai_settings` table (singleton row, id=1)
- Key implementation: `server/storage.ts` (`getMasterAiSettings`, `upsertMasterAiSettings`), `server/llamaService.ts` (`getProviderClient`, `callWithFallback`), routes at `server/routes.ts` (`GET/PUT /api/super-admin/master-ai-settings`)

## Widget Pill/Launcher Offset
- Configurable bottom and side offset for the chatbot pill/launcher position
- Schema: `pill_bottom_offset` and `pill_side_offset` columns in `widget_settings` table (numeric, default 20px)
- Admin UI: Sliders in Widget Settings → "Widget Size & Position" card (0-200px range, step 5)
- Applied in `public/widget.js` across all widget states: pill, open chat iframe, voice orb, mobile/tablet responsive, conversation starters
- Files: `shared/schema.ts`, `client/src/pages/WidgetSettings.tsx`, `public/widget.js`, `server/routes.ts`

## Instagram & WhatsApp AI Agents — Product Tool Calling
- Both Instagram and WhatsApp AI agents now support OpenAI function/tool calling for product search via `get_products`
- Uses `selectRelevantTools()` from `server/aiTools.ts` for smart intent detection — only includes product tool when user asks about products
- Tool execution via `ToolExecutionService.executeTool()` with business-scoped context
- Instagram: Text reply with product names/prices + separate image DM attachments via Graph API (`sendImageMessage` in `instagramService.ts`)
  - `generateAIResponse` returns `{ text, productImages? }` — images collected during tool execution
  - After text reply, sends up to 4 unique valid product images as separate DMs (500ms delay between sends)
  - Each image stored in DB with `messageType: "image"` and `mediaUrl`
- WhatsApp: Text reply with product names/prices + separate image messages via MSG91 API (`sendWhatsAppImage` with `content_type: "image"`)
  - Same pattern as Instagram: `generateAIResponse` returns `{ text, productImages? }`, images sent after text with 500ms delays
- Only `get_products` tool exposed (not `capture_lead` or appointment tools — each channel has its own lead capture flow)
- Graceful fallbacks: per-tool-call error handling, follow-up completion failure returns user-friendly message
- Key files: `server/services/instagramAutoReplyService.ts`, `server/services/instagramService.ts`, `server/services/whatsappAutoReplyService.ts`

## Instagram AI Agent — Lead Collection Fix
- Fixed bug where Instagram AI agent repeatedly asked for mobile number even after user provided it
- Root cause: generic `buildLeadTrainingPrompt()` was used (no conversation context awareness) instead of context-aware `buildLeadCollectionPrompt()` method
- Fix: replaced call site to use `this.buildLeadCollectionPrompt()` which checks both conversation history AND persisted `instagram_leads.extractedData` for already-collected fields
- Persisted lead data (phone_number, email_address, customer_name) is now merged into collected fields before determining what's missing
- Key file: `server/services/instagramAutoReplyService.ts`

## Instagram Comment Auto-Reply
- AI-powered auto-reply to Instagram post comments via Graph API v21.0
- Schema: 6 new columns in `instagram_settings` (commentAutoReplyEnabled, commentReplyMode, commentTriggerKeywords, commentReplyDelay, commentMaxRepliesPerPost, commentIgnoreOwnReplies) + new `instagram_comments` table for history
- Webhook: POST `/api/instagram/webhook` handles both `messaging` (DMs) and `changes.comments` (comment) events
- Service: `server/services/instagramCommentReplyService.ts` — processes comments with dedup, keyword filtering, rate limiting, configurable delay, AI reply generation (gpt-4o-mini, comment-appropriate tone), and posts reply via `POST /{comment-id}/replies`
- **Post Context Resolution**: Fetches post caption + media from Graph API (`/{media-id}?fields=caption,media_type,media_url,thumbnail_url,permalink,children{...}`) and injects into AI prompt so replies are context-aware
  - Conditional GPT-4o-mini vision: runs image analysis when caption is empty/short (<20 chars) OR comment is ambiguous ("what does it mean?", "how much?", emoji-only, etc.)
  - Two-layer caching: post metadata cached separately from vision results (30min TTL via `businessContextCache`), so vision only runs once per post even across multiple comments
  - Handles IMAGE, VIDEO, REEL, CAROUSEL_ALBUM media types; uses thumbnail for video/reel
  - Fail-open: if Graph API or vision fails, falls back to caption-only or no-context reply
- API: `GET /api/instagram/comments` (paginated history with status filter + stats)
- Settings API: PUT `/api/instagram/settings` accepts all new comment fields
- Frontend: "Comment Replies" card on Instagram landing page → `/admin/instagram-comments` (history page with stats cards, status filter, pagination); Comment Auto-Reply settings card in Instagram Config page
- Meta Dashboard requirement: Must subscribe to `comments` webhook field in Instagram Webhooks

## Facebook AI Agent
- Full Facebook AI Agent mirroring the Instagram AI Agent architecture
- Schema: `facebookEnabled` column on `businessAccounts` + 8 new tables: `facebook_settings`, `facebook_messages`, `facebook_comments`, `facebook_flows`, `facebook_flow_steps`, `facebook_flow_sessions`, `facebook_leads`, `facebook_lead_fields`
- Services: `server/services/facebookService.ts` (core API client), `facebookAutoReplyService.ts` (DM auto-reply), `facebookCommentReplyService.ts` (comment auto-reply with post context resolution + conditional vision, same pattern as Instagram), `facebookFlowService.ts` (conversation flows)
- Webhook: `GET/POST /api/facebook/webhook` — handles DM messages (`entry[].messaging[]`) and post comments (`entry[].changes[]` with `field=feed`)
- API routes: settings CRUD, conversations, leads, comments, flows (all under `/api/facebook/*`)
- Frontend pages: FacebookHome, FacebookSettings, FacebookConversations, FacebookLeads, FacebookFlows, FacebookInsights, FacebookComments, FacebookCommentSettings (all under `/admin/facebook*`)
- Sidebar: "Facebook" nav item with blue gradient, conditionally rendered based on `facebookEnabled` flag
- SuperAdmin: Facebook AI Agent toggle in Product Features dialog + blue badge in accounts table
- Meta Dashboard requirements: Add Messenger product, connect Facebook Page, generate Page Access Token, subscribe to webhooks (`messages`, `messaging_postbacks`, `feed`), permissions: `pages_messaging`, `pages_manage_metadata`, `pages_read_engagement`, `pages_manage_engagement`
- Key difference from Instagram: uses `pageId` + `pageAccessToken` instead of `igAccountId` + `igAccessToken`; comment replies use `POST /{comment-id}/comments` (not `/replies`); user profile returns `first_name`/`last_name` (not `username`)

## LeadSquared URL Rules
- Manual URL-to-value mapping rules that override AI extraction for specific URLs
- Schema: `leadsquared_url_rules` table (id, businessAccountId, urlPattern, university, product, isEnabled, createdAt) with unique constraint on (urlPattern, businessAccountId)
- Priority: URL rules are checked first in `extractProductFromUrl()` before cache lookup or AI call
- Matching: Case-insensitive, trailing-slash normalized, supports partial URL matching (contains)
- API: `GET/POST /api/leadsquared/url-rules`, `PUT/DELETE /api/leadsquared/url-rules/:id` (all scoped by businessAccountId)
- Storage: `getUrlRules`, `createUrlRule`, `updateUrlRule`, `deleteUrlRule`, `getUrlRuleByUrl` in `server/storage.ts`
- UI: URL Rules table within the AI URL Extraction card on the LeadSquared settings page, with add/edit/delete/toggle per rule
- LeadSquared settings page: Redesigned as card-based dashboard with 4 feature cards (Connection, Auto-Sync, Field Mappings, AI URL Extraction)

## Salesforce CRM Integration
- Full Salesforce CRM integration mirroring the LeadSquared integration architecture
- **Auth**: OAuth2 Username-Password flow (`POST {loginUrl}/services/oauth2/token`) — no browser redirect needed
- **API**: Salesforce REST API v58.0 — `POST /services/data/v58.0/sobjects/Lead/` to create, `PATCH` to update
- **Schema**: New columns on `business_accounts` (`salesforceEnabled`, `salesforceClientId`, `salesforceClientSecret` encrypted, `salesforceUsername`, `salesforcePassword` encrypted, `salesforceEnvironment`, `salesforceInstanceUrl`); sync tracking on `leads` (`salesforceSyncStatus`, `salesforceSyncedAt`, `salesforceLeadId`, `salesforceSyncError`); new `salesforce_field_mappings` table
- **Service**: `server/services/salesforceService.ts` — `SalesforceService` class with `authenticate()`, `testConnection()`, `createLeadWithMappings()`, `updateLeadWithMappings()`, `buildAttributesFromMappings()`; `DEFAULT_SALESFORCE_FIELD_MAPPINGS` array for seed data
- **Storage**: `getSalesforceFieldMappings`, `getSalesforceFieldMapping`, `createSalesforceFieldMapping`, `updateSalesforceFieldMapping`, `deleteSalesforceFieldMapping`, `seedDefaultSalesforceFieldMappings` in `server/storage.ts`
- **Routes** (`server/routes.ts`): `GET/POST /api/salesforce/settings`, `POST /api/salesforce/test-connection`, `GET/POST/PUT/DELETE /api/salesforce/field-mappings`, `POST /api/salesforce/field-mappings/seed-defaults`, `POST /api/salesforce/sync-lead/:leadId`, `POST /api/salesforce/sync-all`
- **Auto-sync**: Wired alongside LeadSquared in the widget lead capture route — fires in background when `salesforceEnabled === 'true'` and credentials are present
- **Frontend**: `client/src/pages/SalesforceSettings.tsx` at `/admin/salesforce` — same 3-section card dashboard as LeadSquared (Connection Settings, Auto-Sync, Field Mappings); back button → `/admin/crm`
- **CRM page**: Salesforce card added to `CRMIntegrations.tsx` next to LeadSquared card
- **AdminLeads**: Salesforce sync status icons (blue ✓ / red ✗) shown alongside LeadSquared icons; "Sync to Salesforce" / "Retry SF Sync" dropdown items (only visible when Salesforce is enabled)
- **Navigation**: `/admin/salesforce` added to App.tsx routes + AppSidebar "More" tab isActive condition
- Default field mappings: `LastName` (lead.name), `FirstName` (lead.name), `Email` (lead.email), `Phone` (lead.phone), `Company` (custom: "Unknown"), `LeadSource` (custom: "Chroney Chat"), `City` (session.city)

## Virtual Try-On — Multi-Provider Support
- Try-On supports both Google Gemini (`gemini-3-pro-image-preview`) and OpenAI (`gpt-image-1`) as image generation providers
- Provider is determined by the business account's `vistaImageProvider` setting (`'openai'` | `'google'`)
- **OpenAI path**: Composites selfie + product images side-by-side using `sharp`, then calls `images.edit` with `gpt-image-1` and an augmented prompt that describes left=person, right=product
- **Google → OpenAI fallback**: If Google is the selected provider but fails (timeout, API error, safety block), the system automatically retries using OpenAI `gpt-image-1` with the business account's OpenAI key
- Helper function: `performOpenAITryOn()` in `server/routes.ts` — used by both the direct OpenAI path and the Google fallback
- Endpoint: `POST /api/chat/widget/try-on`

## WhatsApp Flow — Dependent / Cascading Dropdowns
- Dropdown steps can be configured to show different options based on the user's answer to a prior step (single or multi-parent field dependency)
- Supports N-level cascading: e.g. Dealer → City → Store. Each child step specifies `dependsOnFields: string[]` (an array of prior `saveToField` names)
- Composite key: multiple parent values are joined by "|" (e.g. "Homelane|Bengaluru") so sibling dealers with the same city name resolve independently
- Auto-chunking: if a resolved option list exceeds 10 items, it is automatically split into sections of 10 to stay within WhatsApp's interactive list limits (max 10 rows per section)
- Fallback options shown when no conditional match is found; graceful degradation when parent field not yet collected
- Schema: stored in existing `options` JSONB column — `dependsOnFields`, `conditionalOptions`, `fallbackOptions` (no DB migration needed)
- Runtime: `resolveStepOptions()` helper in `whatsappFlowService.ts` resolves before each `buildStepResponse()` call, with collectedData passed down to all call sites
- Admin UI: toggle "Options depend on a prior step's answer" in dropdown step editor → parent field picker(s) → per-key mapping editor → fallback options
- Important files: `server/services/whatsappFlowService.ts` (FlowStepOptions, resolveStepOptions, buildStepResponse), `client/src/pages/WhatsApp.tsx` (step editor UI)

## Custom CRM Integration
- Generic, configurable CRM integration that works with any in-house REST API (e.g., Caprion, internal CRMs)
- **Schema**: `custom_crm_settings` table (apiBaseUrl, apiEndpoint, httpMethod, contentType, authType, authKey encrypted, authHeaderName, autoSyncEnabled); `custom_crm_field_mappings` table (crmField, sourceType dynamic/custom, sourceField, customValue); sync tracking columns on both `leads` and `whatsapp_leads` tables (customCrmSyncStatus, customCrmLeadId, customCrmSyncError, customCrmSyncPayload, customCrmSyncedAt)
- **Auth types**: none, api_key (custom header), bearer token, checksum_hmac (Caprion-style ksort + HMAC-SHA256)
- **Content types**: form-data (multipart) and JSON
- **Service**: `server/services/customCrmService.ts` — resolveFieldValue, buildPayload, generateChecksumHmac, syncLead, testConnection
- **Routes**: `GET/POST /api/custom-crm/settings`, `POST /api/custom-crm/test-connection`, `GET/POST/PUT/DELETE /api/custom-crm/field-mappings`, `POST /api/custom-crm/sync-lead/:leadId`
- **Auto-sync**: Fires in background when WhatsApp flow completes and autoSyncEnabled is true; hooked at both MSG91 webhook flow completion points
- **Manual sync**: Via sync-lead endpoint, supports both WhatsApp leads (leadType=whatsapp) and regular leads
- **Frontend**: `client/src/pages/CustomCrmSettings.tsx` at `/admin/custom-crm` — 4-section card dashboard (Connection, Authentication, Auto-Sync, Field Mappings)
- **CRM page**: Custom CRM card added to `CRMIntegrations.tsx` alongside LeadSquared and Salesforce
- **Navigation**: `/admin/custom-crm` in App.tsx routes + AppSidebar "More" tab isActive condition
- **Dynamic source fields**: Fetched dynamically via `GET /api/custom-crm/available-fields` — queries `whatsapp_lead_fields` (for extracted data fields) and `whatsapp_flow_steps` type=upload (for document types) per business. Dropdown grouped into Lead Info / Extracted Data / Documents sections. Core lead fields always available: customerName, customerEmail, customerPhone, loanAmount, address, loanType, senderPhone.
- **Document URL support**: `buildDocumentContext()` helper in routes.ts queries `whatsapp_lead_attachments` by leadId, groups by documentCategory, and populates `leadContext.documents` for CRM sync. resolveFieldValue handles `document.<type>` and `document.<type>.all` patterns.

## Cross-Platform Customer Context Sharing
- Enterprise identity graph linking customers across WhatsApp, Instagram, and Website chatbot
- Phone is primary identifier, email secondary; provisional profiles for anonymous users (e.g. Instagram before phone capture)
- **Schema (4 tables)**: `customer_profiles` (identity + phone/email), `customer_identities` (platform→profile mapping), `customer_memory_snapshots` (AI-generated per-platform conversation summaries), `customer_merge_audit` (forensic trail for profile merges)
- **No data duplication**: Queries existing `whatsapp_leads`, `instagram_messages`, `messages` tables directly for conversation history
- **Performance indexes**: Composite indexes on WhatsApp (business_account_id, sender_phone, received_at DESC), Instagram (business_account_id, sender_id, created_at DESC), and website leads (conversation_id, business_account_id+phone)
- **Services**: `server/services/customerProfileService.ts` (identity resolution, phone/email normalization, profile merging), `server/services/crossPlatformMemoryService.ts` (platform message fetchers, snapshot refresh via gpt-4o-mini, cross-platform context composition)
- **Snapshot refresh**: Fire-and-forget async; triggers when turnsSinceRefresh >= 3 OR lastMessageAt > 30 min stale; uses gpt-4o-mini (temperature 0.1, max_tokens 200)
- **Context injection**: WhatsApp/Instagram: injected as system message before language override (second-to-last position); Website: appended to systemContext string before AI generation
- **All integrations wrapped in try/catch**: Cross-platform failures are non-fatal — never blocks the primary AI response
- **Tenant safety**: Every query scoped by businessAccountId; unique indexes prevent cross-business data leakage; lead-fallback message queries validated through conversations table
- **Phone normalization**: Strips non-digits, handles `00`/`0` prefixes, and truncates to last 10 digits when >10 digits (strips country codes for consistent cross-platform matching)
- **Profile merging**: All mutating operations (audit insert, identity reassignment, snapshot moves, profile update, deletions) wrapped in a single DB transaction for atomicity

## WhatsApp Number Whitelist
- Allows businesses to restrict WhatsApp AI agent responses to only whitelisted phone numbers
- When enabled, non-whitelisted numbers are silently ignored at the webhook level (no message storage, no flow, no AI reply)
- Schema: `whatsapp_whitelist` table (id, businessAccountId, phoneNumber, label, createdAt) with unique constraint on (businessAccountId, phoneNumber); `whitelist_enabled` column in `whatsapp_settings`
- API: `GET/POST/DELETE /api/whatsapp/whitelist`, `POST /api/whatsapp/whitelist/bulk`
- Webhook gate: in MSG91 webhook handler (`server/routes.ts`), checks whitelist after senderPhone normalization and dedup
- UI: Dedicated "Whitelist" card on WhatsApp landing page → navigates to `/admin/whatsapp-whitelist` with toggle, single/bulk add, and number list management
- Default: disabled (all numbers processed as normal)

## Conversation Journeys
- Multi-step conversational flows or visual forms within the chat, supporting both AI-guided and UI-driven modes
- Schema: `conversation_journeys`, `journey_steps`, `journey_sessions`, `journey_responses`
- Services: `server/services/journeyService.ts` (engine), `server/services/journeyOrchestrator.ts` (middleware)
- Frontend: `client/src/pages/ConversationJourneys.tsx`
- **Duplicate Journey**: `POST /api/journeys/:id/duplicate` — clones journey + all steps in a single DB transaction, remaps branching condition step IDs to new cloned step IDs; duplicate button on sidebar journey cards

## SuperAdmin MIS Dashboard
- Management Information System page at `/super-admin/mis` showing aggregated metrics
- Consolidated rows: grouped business accounts show as one row (summed metrics), ungrouped as individual rows
- Metrics: Visitors (MTD/Today from `visitor_daily_stats.openedChatCount`), Leads (count from `leads`), Conversations (count from `conversations`), Conversion Rate (Leads/Visitors*100)
- IST timezone for date calculations, sorted by MTD visitors descending
- Backend: `GET /api/super-admin/mis` in `server/routes.ts`
- Frontend: `client/src/pages/SuperAdminMIS.tsx` — table with totals row, purple theme, auto-refresh every 60s
- Sidebar: "MIS" item in Super Admin group (`AppSidebar.tsx`)

## WhatsApp 24-Hour Session Window Handling
- Tracks the WhatsApp Business API 24-hour session window per customer phone number
- If a customer messaged within the last 24 hours, normal free-form messages are sent; otherwise, an approved template message is sent instead
- **Schema**: `whatsapp_sessions` table (businessAccountId, phoneNumber, lastUserMessageAt, sessionActive) with unique constraint on (businessAccountId, phoneNumber); `session_template_name` and `session_template_namespace` columns on `whatsapp_settings`
- **Service**: `server/services/whatsappSessionService.ts` — `updateSession()` (upserts on every incoming message), `isSessionActive()` (checks 24h window), `sendTemplateMessage()` (sends MSG91 template), `sendWithSessionCheck()` (orchestrates normal vs template), `isSessionExpiredError()` (detects MSG91 error 131047)
- **Webhook integration**: `updateSession()` called in MSG91 webhook handler (both new and old format) on every incoming user message
- **Auto-reply integration**: `sendSessionAwareMessage()` method in `whatsappAutoReplyService.ts` wraps `sendWhatsAppMessage` — checks session first, falls back to template on expiry or 131047 error
- **UI**: Template Name and Template Namespace fields in WhatsApp settings under AI Auto-Reply section
- Key files: `server/services/whatsappSessionService.ts`, `server/services/whatsappAutoReplyService.ts`, `server/routes.ts`, `client/src/pages/WhatsApp.tsx`, `shared/schema.ts`

## Smart Replies
- Keyword-based auto-reply rules that **short-circuit AI entirely** — when a keyword match is found, the configured response is sent directly without any AI/tool/journey processing
- **Schema**: `smart_replies` table (id, businessAccountId, channel, keywords, responseText, responseUrl, priority, isActive, timestamps) with business+channel index
- **Matching**: `server/services/smartReplyService.ts` — case-insensitive substring match on comma-separated keywords; highest-priority active rule wins
- **Short-circuit**: `getSmartReplyResponse()` resolves before AI pipeline; WhatsApp/Instagram check before API key validation; Website chatbot checks after message persistence but before context/AI generation (both streaming and non-streaming)
- **API**: `GET/POST /api/smart-replies/:channel`, `PATCH/DELETE /api/smart-replies/:id` (all business-scoped)
- **Frontend**: `client/src/pages/SmartReplies.tsx` — reusable component accepting `channel` prop; accessed from WhatsApp (`/admin/whatsapp-smart-replies`), Instagram (`/admin/instagram-smart-replies`), and Training (`/admin/smart-replies`) dashboards
