/**
 * Registers every mock endpoint. Loaded lazily by server.ts on the first
 * API call; each module below calls route(...) at import time.
 *
 * research-api: researchApi (accounts, research, prompts), signalsApi
 * (smart columns, standard catalog, subscriptions), adminApi (schedules,
 * model config, run history, signal/notification schedules).
 * chatquery-api: chatApi (/query + chat history).
 */

import './researchApi';
import './signalsApi';
import './adminApi';
import './documentsApi';
import './notesApi';
import './chatApi';
