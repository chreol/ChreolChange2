import { getStoredSessionToken } from '@/components/receipt/AdminAuthGate';
import { adminChangeDb } from '@/services/chreolApi';
import type { ClientOrder, ClientProfile } from '@/services/clientOrders';
import type { ReceiptFormData, SupabaseReceiptRow } from '@/types/receipt';

export type ContactChannel = 'mobile_money' | 'virement' | 'paypal' | 'contact';

export interface ContactSender {
  id: string;
  full_name: string;
  phone: string;
  phone_digits: string;
  email: string | null;
  notes: string | null;
  source: string;
  client_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface ContactBeneficiary {
  id: string;
  full_name: string;
  channel: ContactChannel;
  country: string | null;
  operator_name: string | null;
  phone: string | null;
  phone_digits: string | null;
  iban: string | null;
  bic: string | null;
  bank_name: string | null;
  paypal_type: string | null;
  paypal_value: string | null;
  email: string | null;
  notes: string | null;
  source: string;
  created_at: string;
  updated_at: string;
}

export interface ContactLink {
  sender_id: string;
  beneficiary_id: string;
}

export interface VCardContact {
  fullName: string;
  phone: string;
  email: string;
}

export interface ContactDirectory {
  senders: ContactSender[];
  beneficiaries: ContactBeneficiary[];
  links: ContactLink[];
}

function adminTokenOrThrow(): string {
  const token = getStoredSessionToken();
  if (!token) throw new Error('Session administrateur expirée.');
  return token;
}

function clientOrThrow() {
  const token = adminTokenOrThrow();
  const makeBuilder = (table: string) => {
    const filters: string[] = [];
    let selectCols = '*';
    let orderClause = '';
    let limitCount: number | null = null;
    let op: 'select' | 'insert' | 'upsert' | 'update' | 'delete' = 'select';
    let payload: unknown = undefined;
    let onConflict: string | undefined = undefined;

    const exec = async <T = Record<string, unknown>>(singleMode: 'none' | 'single' | 'maybe'): Promise<{ data: T | null; error: { message: string } | null }> => {
      try {
        const parts: string[] = [];
        if (op === 'select') parts.push(`select=${selectCols}`);
        if (filters.length) parts.push(...filters);
        if (orderClause) parts.push(`order=${orderClause}`);
        if (limitCount !== null) parts.push(`limit=${limitCount}`);
        else if (singleMode !== 'none' && op === 'select') parts.push('limit=1');
        const rows = await adminChangeDb<Record<string, unknown>>(token, {
          table,
          op,
          query: parts.join('&'),
          onConflict,
          payload,
        });
        if (singleMode === 'none') return { data: rows as unknown as T, error: null };
        const first = rows[0] ?? null;
        if (singleMode === 'single' && !first) {
          return { data: null, error: { message: 'Aucun enregistrement retourné' } };
        }
        return { data: first as T | null, error: null };
      } catch (err) {
        return { data: null, error: { message: err instanceof Error ? err.message : 'Erreur API' } };
      }
    };

    const builder = {
      select(cols = '*') {
        selectCols = cols;
        return builder;
      },
      insert(rows: unknown) {
        op = 'insert';
        payload = rows;
        return builder;
      },
      upsert(rows: unknown, opts?: { onConflict?: string }) {
        op = 'upsert';
        payload = rows;
        onConflict = opts?.onConflict;
        return builder;
      },
      update(patch: unknown) {
        op = 'update';
        payload = patch;
        return builder;
      },
      delete() {
        op = 'delete';
        return builder;
      },
      eq(col: string, val: unknown) {
        filters.push(`${col}=eq.${encodeURIComponent(String(val))}`);
        return builder;
      },
      neq(col: string, val: unknown) {
        filters.push(`${col}=neq.${encodeURIComponent(String(val))}`);
        return builder;
      },
      in(col: string, vals: unknown[]) {
        filters.push(`${col}=in.(${vals.map((v) => encodeURIComponent(String(v))).join(',')})`);
        return builder;
      },
      order(col: string, opts?: { ascending?: boolean }) {
        orderClause = `${col}.${opts?.ascending === false ? 'desc' : 'asc'}`;
        return builder;
      },
      limit(n: number) {
        limitCount = n;
        return builder;
      },
      single<T = Record<string, unknown>>() {
        return exec<T>('single');
      },
      maybeSingle<T = Record<string, unknown>>() {
        return exec<T>('maybe');
      },
      then<TResult1 = { data: unknown; error: { message: string } | null }, TResult2 = never>(
        onfulfilled?: ((value: { data: unknown; error: { message: string } | null }) => TResult1 | PromiseLike<TResult1>) | null,
        onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
      ) {
        return exec('none').then(onfulfilled, onrejected);
      },
    };
    return builder;
  };
  return { from: makeBuilder };
}

export function contactDigits(value: string): string {
  return value.replace(/\D/g, '');
}

function missingDirectory(message: string): boolean {
  return /contact_senders|contact_beneficiaries|schema cache|does not exist/i.test(message);
}

export function directorySetupMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error ?? '');
  if (missingDirectory(message)) {
    return 'Le carnet de contacts n’est pas encore créé dans Supabase. Exécutez la migration 015_contact_directory.sql.';
  }
  return message || 'Carnet de contacts indisponible.';
}

export function parseVCard(raw: string): VCardContact[] {
  const unfolded = raw.replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '');
  const cards = unfolded.split(/BEGIN:VCARD/i).slice(1);
  const contacts: VCardContact[] = [];
  for (const card of cards) {
    const body = card.split(/END:VCARD/i)[0] ?? '';
    const lines = body.split('\n').map((line) => line.trim()).filter(Boolean);
    let fullName = '';
    let structuredName = '';
    let phone = '';
    let email = '';
    for (const line of lines) {
      const splitAt = line.indexOf(':');
      if (splitAt < 0) continue;
      const rawKey = line.slice(0, splitAt).split(';')[0]?.toUpperCase() ?? '';
      const key = rawKey.includes('.') ? rawKey.slice(rawKey.lastIndexOf('.') + 1) : rawKey;
      const value = line.slice(splitAt + 1).trim();
      if (!value) continue;
      if (key === 'FN' && !fullName) fullName = value;
      if (key === 'N' && !structuredName) {
        const parts = value.split(';').map((part) => part.trim()).filter(Boolean);
        structuredName = [...parts.slice(1), parts[0]].filter(Boolean).join(' ');
      }
      if (key === 'TEL' && !phone) phone = value.replace(/^tel:/i, '');
      if (key === 'EMAIL' && !email) email = value;
    }
    const name = (fullName || structuredName).trim();
    if (!name && !phone && !email) continue;
    contacts.push({ fullName: name, phone: phone.trim(), email: email.trim() });
  }
  return contacts;
}

export async function loadContactDirectory(): Promise<ContactDirectory> {
  const client = clientOrThrow();
  const [sendersRes, beneficiariesRes, linksRes] = await Promise.all([
    client.from('contact_senders').select('*').order('full_name', { ascending: true }),
    client.from('contact_beneficiaries').select('*').order('full_name', { ascending: true }),
    client.from('contact_sender_beneficiaries').select('sender_id, beneficiary_id'),
  ]);
  const error = sendersRes.error || beneficiariesRes.error || linksRes.error;
  if (error) throw new Error(error.message);
  return {
    senders: (sendersRes.data as ContactSender[]) ?? [],
    beneficiaries: (beneficiariesRes.data as ContactBeneficiary[]) ?? [],
    links: (linksRes.data as ContactLink[]) ?? [],
  };
}

export async function upsertSender(input: {
  fullName: string;
  phone: string;
  email?: string | null;
  notes?: string | null;
  source?: string;
  clientId?: string | null;
}): Promise<ContactSender> {
  const phone = input.phone.trim();
  const digits = contactDigits(phone);
  if (digits.length < 6) throw new Error('Indiquez un numéro WhatsApp valide pour l’expéditeur.');
  const client = clientOrThrow();
  const { data: existing } = await client
    .from('contact_senders')
    .select('*')
    .eq('phone_digits', digits)
    .maybeSingle<ContactSender>();
  const payload = {
    full_name: input.fullName.trim() || existing?.full_name || phone,
    phone,
    phone_digits: digits,
    email: input.email?.trim() || existing?.email || null,
    notes: input.notes?.trim() || existing?.notes || null,
    source: input.source || existing?.source || 'manual',
    client_id: input.clientId ?? existing?.client_id ?? null,
    updated_at: new Date().toISOString(),
  };
  if (existing) {
    const { data, error } = await client.from('contact_senders').update(payload).eq('id', existing.id).select('*').single<ContactSender>();
    if (error || !data) throw new Error(error?.message ?? 'Mise à jour de l’expéditeur impossible.');
    return data;
  }
  const { data, error } = await client.from('contact_senders').insert(payload).select('*').single<ContactSender>();
  if (error || !data) throw new Error(error?.message ?? 'Création de l’expéditeur impossible.');
  return data;
}

export async function updateSender(
  id: string,
  input: { fullName: string; phone: string; email?: string | null; notes?: string | null }
): Promise<ContactSender> {
  const phone = input.phone.trim();
  const digits = contactDigits(phone);
  if (!input.fullName.trim() || digits.length < 6) throw new Error('Nom et WhatsApp de l’expéditeur obligatoires.');
  const client = clientOrThrow();
  const { data: clash } = await client.from('contact_senders').select('id').eq('phone_digits', digits).neq('id', id).maybeSingle();
  if (clash) throw new Error('Un autre expéditeur utilise déjà ce WhatsApp.');
  const { data, error } = await client
    .from('contact_senders')
    .update({
      full_name: input.fullName.trim(),
      phone,
      phone_digits: digits,
      email: input.email?.trim() || null,
      notes: input.notes?.trim() || null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .select('*')
    .single<ContactSender>();
  if (error || !data) throw new Error(error?.message ?? 'Modification de l’expéditeur impossible.');
  return data;
}

export async function deleteSender(id: string): Promise<void> {
  const client = clientOrThrow();
  const { error } = await client.from('contact_senders').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

async function findBeneficiary(input: {
  channel: ContactChannel;
  phone?: string | null;
  iban?: string | null;
  paypalValue?: string | null;
}): Promise<ContactBeneficiary | null> {
  const client = clientOrThrow();
  if ((input.channel === 'mobile_money' || input.channel === 'contact') && input.phone) {
    const digits = contactDigits(input.phone);
    if (!digits) return null;
    const { data } = await client
      .from('contact_beneficiaries')
      .select('*')
      .eq('channel', input.channel)
      .eq('phone_digits', digits)
      .maybeSingle<ContactBeneficiary>();
    return data;
  }
  if (input.channel === 'virement' && input.iban) {
    const { data } = await client
      .from('contact_beneficiaries')
      .select('*')
      .eq('channel', 'virement')
      .eq('iban', input.iban.trim().toUpperCase())
      .maybeSingle<ContactBeneficiary>();
    return data;
  }
  if (input.channel === 'paypal' && input.paypalValue) {
    const { data } = await client
      .from('contact_beneficiaries')
      .select('*')
      .eq('channel', 'paypal')
      .eq('paypal_value', input.paypalValue.trim())
      .maybeSingle<ContactBeneficiary>();
    return data;
  }
  return null;
}

export async function upsertBeneficiary(input: {
  fullName: string;
  channel: ContactChannel;
  country?: string | null;
  operatorName?: string | null;
  phone?: string | null;
  iban?: string | null;
  bic?: string | null;
  bankName?: string | null;
  paypalType?: string | null;
  paypalValue?: string | null;
  email?: string | null;
  notes?: string | null;
  source?: string;
}): Promise<ContactBeneficiary> {
  const phone = input.phone?.trim() || null;
  const digits = phone ? contactDigits(phone) : null;
  const iban = input.iban?.trim().toUpperCase() || null;
  const paypalValue = input.paypalValue?.trim() || null;
  if (input.channel === 'mobile_money' && (!input.fullName.trim() || !digits)) {
    throw new Error('Nom et téléphone du bénéficiaire obligatoires.');
  }
  if (input.channel === 'virement' && (!input.fullName.trim() || !iban)) {
    throw new Error('Nom et IBAN du bénéficiaire obligatoires.');
  }
  if (input.channel === 'paypal' && !paypalValue) {
    throw new Error('Identifiant PayPal du bénéficiaire obligatoire.');
  }
  if (input.channel === 'contact' && !digits && !input.email?.trim()) {
    throw new Error('Indiquez un téléphone ou un email pour ce contact.');
  }
  const existing = await findBeneficiary({ channel: input.channel, phone, iban, paypalValue });
  const client = clientOrThrow();
  const payload = {
    full_name: input.fullName.trim() || existing?.full_name || phone || paypalValue || iban || 'Contact',
    channel: input.channel,
    country: input.country?.trim() || existing?.country || null,
    operator_name: input.operatorName?.trim() || existing?.operator_name || null,
    phone: phone || existing?.phone || null,
    phone_digits: digits || existing?.phone_digits || null,
    iban: iban || existing?.iban || null,
    bic: input.bic?.trim().toUpperCase() || existing?.bic || null,
    bank_name: input.bankName?.trim() || existing?.bank_name || null,
    paypal_type: input.paypalType?.trim() || existing?.paypal_type || null,
    paypal_value: paypalValue || existing?.paypal_value || null,
    email: input.email?.trim() || existing?.email || null,
    notes: input.notes?.trim() || existing?.notes || null,
    source: input.source || existing?.source || 'manual',
    updated_at: new Date().toISOString(),
  };
  if (existing) {
    const { data, error } = await client.from('contact_beneficiaries').update(payload).eq('id', existing.id).select('*').single<ContactBeneficiary>();
    if (error || !data) throw new Error(error?.message ?? 'Mise à jour du bénéficiaire impossible.');
    return data;
  }
  const { data, error } = await client.from('contact_beneficiaries').insert(payload).select('*').single<ContactBeneficiary>();
  if (error || !data) throw new Error(error?.message ?? 'Création du bénéficiaire impossible.');
  return data;
}

export async function updateBeneficiary(
  id: string,
  input: {
    fullName: string;
    channel: ContactChannel;
    country?: string | null;
    operatorName?: string | null;
    phone?: string | null;
    iban?: string | null;
    bic?: string | null;
    bankName?: string | null;
    paypalType?: string | null;
    paypalValue?: string | null;
    email?: string | null;
    notes?: string | null;
  }
): Promise<ContactBeneficiary> {
  const client = clientOrThrow();
  const phone = input.phone?.trim() || null;
  const { data, error } = await client
    .from('contact_beneficiaries')
    .update({
      full_name: input.fullName.trim(),
      channel: input.channel,
      country: input.country?.trim() || null,
      operator_name: input.operatorName?.trim() || null,
      phone,
      phone_digits: phone ? contactDigits(phone) : null,
      iban: input.iban?.trim().toUpperCase() || null,
      bic: input.bic?.trim().toUpperCase() || null,
      bank_name: input.bankName?.trim() || null,
      paypal_type: input.paypalType?.trim() || null,
      paypal_value: input.paypalValue?.trim() || null,
      email: input.email?.trim() || null,
      notes: input.notes?.trim() || null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .select('*')
    .single<ContactBeneficiary>();
  if (error || !data) throw new Error(error?.message ?? 'Modification du bénéficiaire impossible.');
  return data;
}

export async function deleteBeneficiary(id: string): Promise<void> {
  const client = clientOrThrow();
  const { error } = await client.from('contact_beneficiaries').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

export async function linkSenderBeneficiary(senderId: string, beneficiaryId: string): Promise<void> {
  const client = clientOrThrow();
  const { error } = await client.from('contact_sender_beneficiaries').upsert(
    { sender_id: senderId, beneficiary_id: beneficiaryId },
    { onConflict: 'sender_id,beneficiary_id' }
  );
  if (error) throw new Error(error.message);
}

export function beneficiaryFromForm(form: ReceiptFormData): Parameters<typeof upsertBeneficiary>[0] | null {
  if (form.channel === 'mobile_money') {
    if (!form.mmRecipientName.trim() || !contactDigits(form.mmRecipientPhone)) return null;
    return {
      fullName: form.mmRecipientName,
      channel: 'mobile_money',
      country: form.mmCountry === 'Autre' ? form.mmCustomCountry : form.mmCountry,
      operatorName: form.mmOperator,
      phone: form.mmRecipientPhone,
      source: 'invoice',
    };
  }
  if (form.channel === 'virement') {
    if (!form.virRecipientName.trim() || !form.virIban.trim()) return null;
    return {
      fullName: form.virRecipientName,
      channel: 'virement',
      iban: form.virIban,
      bic: form.virBic,
      bankName: form.virBankName,
      source: 'invoice',
    };
  }
  if (!form.ppIdentifierValue.trim()) return null;
  return {
    fullName: form.ppRecipientName || form.ppIdentifierValue,
    channel: 'paypal',
    paypalType: form.ppIdentifierType,
    paypalValue: form.ppIdentifierValue,
    source: 'invoice',
  };
}

export async function rememberInvoiceContacts(form: ReceiptFormData): Promise<void> {
  if (!contactDigits(form.senderPhone)) return;
  const sender = await upsertSender({
    fullName: form.senderName,
    phone: form.senderPhone,
    source: 'invoice',
  });
  const beneficiaryInput = beneficiaryFromForm(form);
  if (!beneficiaryInput) return;
  const beneficiary = await upsertBeneficiary(beneficiaryInput);
  await linkSenderBeneficiary(sender.id, beneficiary.id);
}

export function applySenderToForm(form: ReceiptFormData, sender: ContactSender): void {
  form.senderName = sender.full_name;
  form.senderPhone = sender.phone;
}

export function applyBeneficiaryToForm(form: ReceiptFormData, beneficiary: ContactBeneficiary): void {
  if (beneficiary.channel === 'virement') {
    form.channel = 'virement';
    form.virRecipientName = beneficiary.full_name;
    form.virIban = beneficiary.iban ?? '';
    form.virBic = beneficiary.bic ?? '';
    form.virBankName = beneficiary.bank_name ?? '';
    return;
  }
  if (beneficiary.channel === 'paypal') {
    form.channel = 'paypal';
    form.ppRecipientName = beneficiary.full_name;
    form.ppIdentifierType = (beneficiary.paypal_type as ReceiptFormData['ppIdentifierType']) || 'email';
    form.ppIdentifierValue = beneficiary.paypal_value ?? beneficiary.email ?? '';
    return;
  }
  form.channel = 'mobile_money';
  form.mmRecipientName = beneficiary.full_name;
  form.mmRecipientPhone = beneficiary.phone ?? '';
  if (beneficiary.country) form.mmCountry = beneficiary.country;
  if (beneficiary.operator_name) form.mmOperator = beneficiary.operator_name as ReceiptFormData['mmOperator'];
}

export async function importVCards(input: {
  text: string;
  target: 'senders' | 'beneficiaries';
  senderId?: string | null;
  clientId?: string | null;
}): Promise<number> {
  const contacts = parseVCard(input.text);
  if (contacts.length === 0) throw new Error('Aucun contact lisible dans ce fichier vCard.');
  let saved = 0;
  for (const contact of contacts) {
    if (input.target === 'senders') {
      if (contactDigits(contact.phone).length < 6) continue;
      await upsertSender({
        fullName: contact.fullName,
        phone: contact.phone,
        email: contact.email || null,
        source: 'vcard',
        clientId: input.clientId ?? null,
      });
      saved += 1;
      continue;
    }
    if (!contact.phone && !contact.email) continue;
    const beneficiary = await upsertBeneficiary({
      fullName: contact.fullName || contact.phone || contact.email,
      channel: contact.phone ? 'contact' : 'paypal',
      phone: contact.phone || null,
      email: contact.email || null,
      paypalType: contact.phone ? null : 'email',
      paypalValue: contact.phone ? null : contact.email,
      source: 'vcard',
    });
    if (input.senderId) await linkSenderBeneficiary(input.senderId, beneficiary.id);
    saved += 1;
  }
  if (saved === 0) throw new Error('Aucun contact du fichier n’avait un numéro ou un email utilisable.');
  return saved;
}

function beneficiaryFromReceipt(row: SupabaseReceiptRow): Parameters<typeof upsertBeneficiary>[0] | null {
  const form = row.recipient_data?.form;
  if (!form) return null;
  return beneficiaryFromForm(form);
}

export async function backfillContactDirectory(input: {
  receipts: SupabaseReceiptRow[];
  profiles: ClientProfile[];
  orders: ClientOrder[];
}): Promise<void> {
  const client = clientOrThrow();
  const rememberSender = async (inputSender: {
    fullName: string;
    phone: string;
    email?: string | null;
    source: string;
    clientId?: string | null;
  }): Promise<ContactSender | null> => {
    const digits = contactDigits(inputSender.phone);
    if (digits.length < 6) return null;
    const { data: existing } = await client
      .from('contact_senders')
      .select('*')
      .eq('phone_digits', digits)
      .maybeSingle<ContactSender>();
    if (existing) return existing;
    return upsertSender(inputSender);
  };
  const rememberBeneficiary = async (
    inputBeneficiary: Parameters<typeof upsertBeneficiary>[0]
  ): Promise<ContactBeneficiary> => {
    const existing = await findBeneficiary({
      channel: inputBeneficiary.channel,
      phone: inputBeneficiary.phone,
      iban: inputBeneficiary.iban,
      paypalValue: inputBeneficiary.paypalValue,
    });
    if (existing) return existing;
    return upsertBeneficiary(inputBeneficiary);
  };

  for (const profile of input.profiles) {
    await rememberSender({
      fullName: profile.full_name,
      phone: profile.phone,
      email: profile.email,
      source: 'client',
      clientId: profile.id,
    });
  }
  for (const row of input.receipts) {
    const sender = await rememberSender({
      fullName: row.sender_name ?? '',
      phone: row.sender_phone,
      source: 'receipt',
    });
    if (!sender) continue;
    const beneficiaryInput = beneficiaryFromReceipt(row);
    if (!beneficiaryInput) continue;
    const beneficiary = await rememberBeneficiary({ ...beneficiaryInput, source: 'receipt' });
    await linkSenderBeneficiary(sender.id, beneficiary.id);
  }
  for (const order of input.orders) {
    const sender = await rememberSender({
      fullName: order.client_name,
      phone: order.client_phone,
      email: order.client_email,
      source: 'order',
      clientId: order.client_id,
    });
    if (!sender) continue;
    if (!order.beneficiary_name && !order.beneficiary_contact) continue;
    const channel: ContactChannel =
      order.service_type === 'VIREMENT' ? 'virement' : order.service_type === 'PAYPAL' ? 'paypal' : 'mobile_money';
    const beneficiary = await rememberBeneficiary({
      fullName: order.beneficiary_name || order.beneficiary_contact || 'Bénéficiaire',
      channel,
      country: order.country,
      operatorName: order.operator_name,
      phone: channel === 'mobile_money' ? order.beneficiary_contact : null,
      iban: channel === 'virement' ? order.beneficiary_contact : null,
      paypalValue: channel === 'paypal' ? order.beneficiary_contact : null,
      paypalType: channel === 'paypal' ? 'email' : null,
      source: 'order',
    });
    await linkSenderBeneficiary(sender.id, beneficiary.id);
  }
}
