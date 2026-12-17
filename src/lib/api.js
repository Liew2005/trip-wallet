import { supabase, setTripId } from './supabase.js'

const check = ({ data, error }) => {
  if (error) throw new Error(error.message)
  return data
}

export async function createTrip({ name, baseCurrency, memberNames }) {
  const id = crypto.randomUUID()
  setTripId(id)
  check(await supabase.from('trips').insert({ id, name, base_currency: baseCurrency }))
  const members = check(
    await supabase.from('members').insert(memberNames.map((n) => ({ trip_id: id, name: n }))).select(),
  )
  return { id, members }
}

export async function loadTrip(tripId) {
  setTripId(tripId)
  const [trip, members, expenses, splits, contributions, settlements] = await Promise.all([
    supabase.from('trips').select('*').eq('id', tripId).maybeSingle(),
    supabase.from('members').select('*').order('created_at'),
    supabase.from('expenses').select('*').order('spent_on', { ascending: false }).order('created_at', { ascending: false }),
    supabase.from('expense_splits').select('*'),
    supabase.from('pool_contributions').select('*').order('created_at', { ascending: false }),
    supabase.from('settlements').select('*').order('created_at', { ascending: false }),
  ]).then((rs) => rs.map(check))
  if (!trip) return null
  const byExpense = {}
  for (const s of splits) (byExpense[s.expense_id] ||= []).push(s)
  return {
    trip,
    members,
    expenses: expenses.map((e) => ({ ...e, splits: byExpense[e.id] ?? [] })),
    contributions,
    settlements,
  }
}

export async function addMember(tripId, name) {
  return check(await supabase.from('members').insert({ trip_id: tripId, name }).select().single())
}

/** Resize + recompress a photo on the phone so receipts stay small (free-tier friendly). */
export async function compressImage(file, maxSide = 1280, quality = 0.72) {
  const bmp = await createImageBitmap(file)
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bmp.width * scale)
  canvas.height = Math.round(bmp.height * scale)
  canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height)
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not process photo'))), 'image/jpeg', quality),
  )
}

export async function uploadReceipt(tripId, file) {
  const blob = await compressImage(file)
  const path = `${tripId}/${crypto.randomUUID()}.jpg`
  const { error } = await supabase.storage.from('receipts').upload(path, blob, { contentType: 'image/jpeg' })
  if (error) throw new Error(error.message)
  return path
}

export const receiptUrl = (path) =>
  path ? supabase.storage.from('receipts').getPublicUrl(path).data.publicUrl : null

export async function removeReceipt(path) {
  if (path) await supabase.storage.from('receipts').remove([path])
}

/** Insert or update an expense together with its splits. */
export async function saveExpense({ tripId, id, fields, shares }) {
  let expenseId = id
  if (id) {
    check(await supabase.from('expenses').update(fields).eq('id', id))
    check(await supabase.from('expense_splits').delete().eq('expense_id', id))
  } else {
    const row = check(await supabase.from('expenses').insert({ ...fields, trip_id: tripId }).select().single())
    expenseId = row.id
  }
  const rows = Object.entries(shares).map(([member_id, share_cents]) => ({
    expense_id: expenseId, trip_id: tripId, member_id, share_cents,
  }))
  check(await supabase.from('expense_splits').insert(rows))
  return expenseId
}

export async function deleteExpense(expense) {
  check(await supabase.from('expenses').delete().eq('id', expense.id))
  await removeReceipt(expense.receipt_path)
}

export async function addContribution(tripId, memberId, amountCents, currency, note, rate = null) {
  check(await supabase.from('pool_contributions').insert({ trip_id: tripId, member_id: memberId, amount_cents: amountCents, currency, note, ...(rate > 0 ? { rate } : {}) }))
}
export async function deleteContribution(id) {
  check(await supabase.from('pool_contributions').delete().eq('id', id))
}
export async function addSettlement(tripId, from, to, cents, currency) {
  check(await supabase.from('settlements').insert({ trip_id: tripId, from_member: from, to_member: to, amount_cents: cents, currency }))
}
export async function deleteSettlement(id) {
  check(await supabase.from('settlements').delete().eq('id', id))
}

// Lightweight live sync: every write pings a broadcast channel, other phones refetch.
export function joinSync(tripId, onChange) {
  const channel = supabase.channel(`trip:${tripId}`, { config: { broadcast: { self: false } } })
  channel.on('broadcast', { event: 'changed' }, onChange).subscribe()
  return {
    ping: () => channel.send({ type: 'broadcast', event: 'changed', payload: {} }),
    close: () => supabase.removeChannel(channel),
  }
}
