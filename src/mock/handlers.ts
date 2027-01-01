/**
 * Registers every mock endpoint. Loaded lazily by server.ts on the first
 * API call; each module below calls route(...) at import time.
 *
 * research-api: researchApi (research, prompts), accountsApi (accounts
 * lists, my-accounts, custom accounts, saved views), signalsApi (smart
 * columns incl. per-view columns, signal-config, refresh + generation
 * status, standard catalog, subscriptions, cell deep dive),
 * sourceDomainsApi (research source domains),
 * adminApi (schedules, model config, run history, signal/notification/ADL
 * sync schedules), documentsApi, notesApi, insightsApi (Home feed + deep
 * dive), crmApi (account contacts and opportunities).
 * chatquery-api: chatApi (/query incl. stop + busy, chat history).
 */

import './researchApi';
import './signalsApi';
import './accountsApi';
import './sourceDomainsApi';
import './adminApi';
import './documentsApi';
import './notesApi';
import './insightsApi';
import './crmApi';
import './chatApi';
