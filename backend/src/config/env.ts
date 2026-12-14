import dotenv from 'dotenv';

dotenv.config();

export const env = {
  port: Number(process.env.PORT ?? 4000),
  nodeEnv: process.env.NODE_ENV ?? 'development',
  corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
  supabaseUrl: process.env.SUPABASE_URL ?? '',
  supabaseAnonKey: process.env.SUPABASE_ANON_KEY ?? '',
  supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY ?? '',
  supabasePodBucket: process.env.SUPABASE_POD_BUCKET ?? 'delivery-proofs',
  osrmBaseUrl: process.env.OSRM_BASE_URL ?? 'https://router.project-osrm.org',
  nominatimBaseUrl: process.env.NOMINATIM_BASE_URL ?? 'https://nominatim.openstreetmap.org',
  jwtSecret: process.env.JWT_SECRET ?? 'fleetflow-dev-secret-change-in-prod',
};

export function isSupabaseConfigured(): boolean {
  return (
    Boolean(env.supabaseUrl) &&
    Boolean(env.supabaseServiceRoleKey) &&
    !env.supabaseUrl.includes('your-project')
  );
}
