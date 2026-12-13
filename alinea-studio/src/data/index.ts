import { DEMO_MODE } from '@/lib/config';
import type { Api } from './api';
import { createDemoApi } from './demoApi';
import { createSupabaseApi } from './supabaseApi';

export const api: Api = DEMO_MODE ? createDemoApi() : createSupabaseApi();
