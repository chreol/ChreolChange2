// Supabase Edge Function: admin-api
// Proxy sécurisé pour toutes les mutations Admin (client_orders, client_profiles,
// client_messages, receipts, blocked_ips).
// Authentification obligatoire via le jeton de session OTP (`admin_sessions`).

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-admin-token',
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function verifyAdminSession(
  supabase: ReturnType<typeof createClient>,
  token: string | null | undefined
): Promise<boolean> {
  const raw = (token ?? '').trim();
  if (!raw) return false;
  const hash = await sha256Hex(raw);
  const { data } = await supabase
    .from('admin_sessions')
    .select('id, expires_at')
    .eq('token_hash', hash)
    .gt('expires_at', new Date().toISOString())
    .maybeSingle();
  return Boolean(data);
}

interface AdminApiBody {
  action:
    | 'update_client_profile'
    | 'delete_client_profile'
    | 'update_order_status'
    | 'update_order_disbursed'
    | 'update_order'
    | 'delete_order'
    | 'unlink_receipt_orders'
    | 'mark_thread_read'
    | 'insert_admin_message'
    | 'upsert_receipt'
    | 'update_receipt'
    | 'delete_receipt'
    | 'insert_accounting_entry'
    | 'ban_ip'
    | 'unban_ip'
    | 'list_blocked_ips';
  adminToken?: string;
  id?: string;
  patch?: Record<string, unknown>;
  payload?: Record<string, unknown>;
  clientId?: string | null;
  senderPhone?: string;
  receiptNumber?: string;
  storagePaths?: string[];
  ip?: string;
  reason?: string;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse({ error: 'Configuration Supabase manquante.' }, 500);
    }

    const body = (await req.json()) as AdminApiBody;
    const supabase = createClient(supabaseUrl, serviceRoleKey);

    const token = req.headers.get('x-admin-token') || body.adminToken;
    const ok = await verifyAdminSession(supabase, token);
    if (!ok) {
      return jsonResponse({ error: 'Session administrateur invalide ou expirée.' }, 401);
    }

    switch (body.action) {
      case 'update_client_profile': {
        if (!body.id || !body.patch) return jsonResponse({ error: 'id et patch requis.' }, 400);
        const { data, error } = await supabase
          .from('client_profiles')
          .update(body.patch)
          .eq('id', body.id)
          .select('id, member_number, email, full_name, phone, avatar_url, auth_provider, wants_email_updates, is_blocked, admin_notes, created_at')
          .single();
        if (error || !data) return jsonResponse({ error: error?.message ?? 'Erreur' }, 400);
        return jsonResponse({ data });
      }

      case 'delete_client_profile': {
        if (!body.id) return jsonResponse({ error: 'id requis.' }, 400);
        const { error } = await supabase.from('client_profiles').delete().eq('id', body.id);
        if (error) return jsonResponse({ error: error.message }, 400);
        return jsonResponse({ ok: true });
      }

      case 'update_order_status':
      case 'update_order_disbursed':
      case 'update_order': {
        if (!body.id || !body.patch) return jsonResponse({ error: 'id et patch requis.' }, 400);
        const { data, error } = await supabase
          .from('client_orders')
          .update(body.patch)
          .eq('id', body.id)
          .select('*')
          .single();
        if (error || !data) return jsonResponse({ error: error?.message ?? 'Erreur' }, 400);
        return jsonResponse({ data });
      }

      case 'delete_order': {
        if (!body.id) return jsonResponse({ error: 'id requis.' }, 400);
        const { error } = await supabase.from('client_orders').delete().eq('id', body.id);
        if (error) return jsonResponse({ error: error.message }, 400);
        return jsonResponse({ ok: true });
      }

      case 'unlink_receipt_orders': {
        const receipt = (body.receiptNumber ?? '').trim();
        if (!receipt) return jsonResponse({ ok: true });
        const patch = { linked_receipt_number: null, updated_at: new Date().toISOString() };
        await supabase.from('client_orders').update(patch).eq('linked_receipt_number', receipt);
        await supabase
          .from('baume_orders')
          .update(patch)
          .eq('linked_receipt_number', receipt)
          .then(() => undefined, () => undefined);
        return jsonResponse({ ok: true });
      }

      case 'mark_thread_read': {
        let q = supabase
          .from('client_messages')
          .update({ is_read_by_admin: true, status: 'LU' })
          .eq('is_read_by_admin', false);
        if (body.clientId) q = q.eq('client_id', body.clientId);
        else if (body.senderPhone) q = q.eq('sender_phone', body.senderPhone);
        const { error } = await q;
        if (error) return jsonResponse({ error: error.message }, 400);
        return jsonResponse({ ok: true });
      }

      case 'insert_admin_message': {
        if (!body.payload) return jsonResponse({ error: 'payload requis.' }, 400);
        const { error } = await supabase.from('client_messages').insert(body.payload);
        if (error) return jsonResponse({ error: error.message }, 400);
        return jsonResponse({ ok: true });
      }

      case 'upsert_receipt': {
        if (!body.payload) return jsonResponse({ error: 'payload requis.' }, 400);
        const { data, error } = await supabase
          .from('receipts')
          .upsert(body.payload, { onConflict: 'receipt_number' })
          .select('*')
          .single();
        if (error || !data) return jsonResponse({ error: error?.message ?? 'Erreur' }, 400);
        return jsonResponse({ data });
      }

      case 'update_receipt': {
        if (!body.id || !body.patch) return jsonResponse({ error: 'id et patch requis.' }, 400);
        const { data, error } = await supabase
          .from('receipts')
          .update(body.patch)
          .eq('id', body.id)
          .select('*')
          .single();
        if (error || !data) return jsonResponse({ error: error?.message ?? 'Erreur' }, 400);
        return jsonResponse({ data });
      }

      case 'delete_receipt': {
        if (!body.id) return jsonResponse({ error: 'id requis.' }, 400);
        if (Array.isArray(body.storagePaths) && body.storagePaths.length > 0) {
          await supabase.storage.from('receipts-files').remove(body.storagePaths);
        }
        const { error } = await supabase.from('receipts').delete().eq('id', body.id);
        if (error) return jsonResponse({ error: error.message }, 400);
        return jsonResponse({ ok: true });
      }

      case 'insert_accounting_entry': {
        if (!body.payload) return jsonResponse({ error: 'payload requis.' }, 400);
        const { data, error } = await supabase
          .from('receipts')
          .insert(body.payload)
          .select('*')
          .single();
        if (error || !data) return jsonResponse({ error: error?.message ?? 'Erreur' }, 400);
        return jsonResponse({ data });
      }

      case 'ban_ip': {
        if (!body.ip) return jsonResponse({ error: 'ip requise.' }, 400);
        const { error } = await supabase.from('blocked_ips').upsert({
          ip: body.ip.trim(),
          reason: body.reason?.trim() || 'Ban manuel Admin',
          auto_banned: false,
          banned_until: null,
        });
        if (error) return jsonResponse({ error: error.message }, 400);
        return jsonResponse({ ok: true });
      }

      case 'unban_ip': {
        if (!body.ip) return jsonResponse({ error: 'ip requise.' }, 400);
        const { error } = await supabase.from('blocked_ips').delete().eq('ip', body.ip.trim());
        if (error) return jsonResponse({ error: error.message }, 400);
        return jsonResponse({ ok: true });
      }

      case 'list_blocked_ips': {
        const { data, error } = await supabase
          .from('blocked_ips')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(200);
        if (error) return jsonResponse({ error: error.message }, 400);
        return jsonResponse({ data: data ?? [] });
      }

      default:
        return jsonResponse({ error: 'Action invalide.' }, 400);
    }
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Erreur interne' },
      500
    );
  }
});
