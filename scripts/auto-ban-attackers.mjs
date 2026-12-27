#!/usr/bin/env node
/**
 * Script de détection d'attaques et d'auto-ban IP pour CHREOL EMPIRE TRANSFERT.
 *
 * Prérequis :
 *   SUPABASE_URL=https://xxx.supabase.co
 *   SUPABASE_SERVICE_ROLE_KEY=eyJ...
 *
 * Usage :
 *   node scripts/auto-ban-attackers.mjs              # Détecte les IPs suspectes et les bannit
 *   node scripts/auto-ban-attackers.mjs --ban 1.2.3.4 "Motif"
 *   node scripts/auto-ban-attackers.mjs --cleanup    # Supprime aussi les comptes/commandes/messages @example.com
 */

import { createClient } from '@supabase/supabase-js';

const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !serviceKey) {
  console.error('❌ Définissez SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY dans votre environnement.');
  process.exit(1);
}

const supabase = createClient(url, serviceKey);
const args = process.argv.slice(2);

async function banIp(ip, reason) {
  const { error } = await supabase.from('blocked_ips').upsert({
    ip: ip.trim(),
    reason,
    auto_banned: true,
    banned_until: null,
  });
  if (error) throw new Error(`Ban IP ${ip} échoué : ${error.message}`);
  console.log(`🚫 IP bannie : ${ip} (${reason})`);
}

async function main() {
  const banIdx = args.indexOf('--ban');
  if (banIdx !== -1 && args[banIdx + 1]) {
    const ip = args[banIdx + 1];
    const reason = args[banIdx + 2] || 'Ban manuel administrateur';
    await banIp(ip, reason);
    return;
  }

  // 1. Inspecter les logs d'audit IP (si migration 012 appliquée)
  const { data: auditRows, error: auditErr } = await supabase
    .from('security_audit_logs')
    .select('ip, email, action, is_suspicious, created_at')
    .order('created_at', { ascending: false })
    .limit(500);

  if (auditErr) {
    console.warn('⚠️ Table security_audit_logs absente (exécutez 012_security_ip_bans.sql).');
  } else if (auditRows?.length) {
    const countsByIp = new Map();
    const suspiciousIps = new Map();

    for (const row of auditRows) {
      countsByIp.set(row.ip, (countsByIp.get(row.ip) || 0) + 1);
      if (row.is_suspicious || (row.email && /@(example|test)\./i.test(row.email))) {
        suspiciousIps.set(row.ip, `Activité suspecte (${row.email || row.action})`);
      }
    }

    for (const [ip, count] of countsByIp.entries()) {
      if (count >= 15 && !suspiciousIps.has(ip)) {
        suspiciousIps.set(ip, `Volume anormal (${count} requêtes)`);
      }
    }

    for (const [ip, reason] of suspiciousIps.entries()) {
      await banIp(ip, reason);
    }
    console.log(`✅ Analyse audit terminée (${suspiciousIps.size} IP(s) bannie(s)).`);
  }

  // 2. Lister les inscriptions / commandes / messages factices en base
  const { data: fakeProfiles } = await supabase
    .from('client_profiles')
    .select('id, member_number, full_name, email, phone, created_at')
    .or('email.ilike.%@example.com,full_name.ilike.Artex%,full_name.ilike.%<img%,full_name.ilike.%onerror=%');

  const { data: fakeOrders } = await supabase
    .from('client_orders')
    .select('id, order_number, client_name, client_phone, status, created_at')
    .or('order_number.ilike.ARTEX%,client_name.ilike.Artex%,client_email.ilike.%@example.com,client_name.ilike.%<img%,client_name.ilike.%onerror=%');

  const { data: fakeMessages } = await supabase
    .from('client_messages')
    .select('id, sender_name, sender_email, subject, created_at')
    .or('sender_email.ilike.%@example.com,sender_name.ilike.Artex%,sender_name.ilike.%<img%,message.ilike.%onerror=%');

  console.log(`🔎 Enregistrements suspects détectés :`);
  console.log(`   - Profils  : ${fakeProfiles?.length ?? 0}`);
  console.log(`   - Commandes: ${fakeOrders?.length ?? 0}`);
  console.log(`   - Messages : ${fakeMessages?.length ?? 0}`);

  if (args.includes('--cleanup')) {
    if (fakeOrders?.length) {
      await supabase.from('client_orders').delete().in('id', fakeOrders.map((r) => r.id));
    }
    if (fakeMessages?.length) {
      await supabase.from('client_messages').delete().in('id', fakeMessages.map((r) => r.id));
    }
    if (fakeProfiles?.length) {
      await supabase.from('client_profiles').delete().in('id', fakeProfiles.map((r) => r.id));
    }
    console.log('🧹 Enregistrements factices supprimés.');
  }
}

main().catch((err) => {
  console.error('❌ Erreur :', err.message);
  process.exit(1);
});
