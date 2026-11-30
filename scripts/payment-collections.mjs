import {randomUUID} from 'node:crypto';
import {inputDate} from '../public/grid-model.js';

function localDay(value) {
  return inputDate(value).slice(0, 10);
}

function plusDays(day, count) {
  const date = new Date(day + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
}

export function collectionPlan(record, view, now = Date.now()) {
  const p = record.payment;
  const log = p.collectionEmails || [];
  const last = log.at(-1);
  if (p.collectionDecision) return {state:p.collectionDecision.kind};
  if (p.sent && view.balance != null && view.balance <= 0) return {state:'Settled'};
  if (p.objection || p.escalations.length) return {state:'Manual review'};
  if (last && last.status !== 'Accepted by provider') return {state:'Check email submission'};
  if (log.length >= 4) return {state:'Sequence complete'};
  if (!view.complete || !view.released || !p.sent || !(view.balance > 0) || view.missing.length ||
      view.amounts.balanceType !== 'Client' || !p.invoice?.recipient) return {state:'Awaiting eligible client invoice'};
  const dates = [plusDays(localDay(record.projectCompletion.at),14), plusDays(view.amounts.dueDate,1)];
  if (last) dates.push(plusDays(localDay(last.at),7));
  // The collection contact budget includes the invoice and manual payment conversations.
  const contacts = [...p.followUps.map(f=>f.at), ...log.map(e=>e.at), p.sent.at].filter(Boolean).map(localDay).sort().reverse();
  if (contacts[2]) dates.push(plusDays(contacts[2],7));
  if (contacts[9]) dates.push(plusDays(contacts[9],31));
  const follow = p.followUps.at(-1);
  if (follow) {
    dates.push(plusDays(localDay(follow.at),7));
    if (follow.promisedDate) dates.push(plusDays(follow.promisedDate,1));
    if (follow.nextDate) dates.push(follow.nextDate);
  }
  let nextDate = dates.sort().at(-1);
  const local = inputDate(now);
  if (nextDate < local.slice(0,10)) nextDate=local.slice(0,10);
  if (nextDate===local.slice(0,10) && local.slice(11,16)>='16:00') nextDate=plusDays(nextDate,1);
  while ([0,6].includes(new Date(nextDate+'T00:00:00Z').getUTCDay())) nextDate=plusDays(nextDate,1);
  return {state:localDay(now) >= nextDate && local.slice(11,16)>='10:00' ? 'Due' : 'Scheduled', nextDate, number:log.length + 1};
}

export function collectionEmail(record, view, plan, now) {
  const amount = new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD'}).format(view.balance / 100);
  const invoice = view.amounts.invoiceNo || record.fields['Sale ID'];
  const lines = [
    'Our records show an outstanding payment for your installation.',
    'We are following up on the outstanding balance for your installation.',
    'Please contact us about the outstanding balance so we can agree on the next step.',
    'This is the last scheduled reminder about the outstanding balance for your installation.'
  ];
  return {key:randomUUID(),number:plan.number,at:new Date(now).toISOString(),status:'Submission pending',
    recipient:record.payment.invoice.recipient, subject:'Your Yello installation invoice',
    text:[lines[plan.number-1], 'Reference: ' + invoice, 'Balance: ' + amount,
      'Invoice due: ' + view.amounts.dueDate,
      'If you have paid, think this amount is incorrect, or need more time, please reply so we can review your account.',
      'Yello Energy Group'].join('\n\n')};
}

export function emailConfigured(env = process.env) {
  return Boolean(env.WORK_CRM_COLLECTION_RESEND_KEY && env.WORK_CRM_COLLECTION_FROM && env.WORK_CRM_COLLECTION_REPLY_TO);
}

export async function submitCollectionEmail(message) {
  const response = await fetch('https://api.resend.com/emails', {
    method:'POST', redirect:'error', signal:AbortSignal.timeout(8000),
    headers:{Authorization:'Bearer ' + process.env.WORK_CRM_COLLECTION_RESEND_KEY,
      'Content-Type':'application/json','Idempotency-Key':message.key},
    body:JSON.stringify({from:process.env.WORK_CRM_COLLECTION_FROM,to:[message.recipient],
      reply_to:process.env.WORK_CRM_COLLECTION_REPLY_TO,subject:message.subject,text:message.text})
  });
  if (!response.ok) throw Error('Provider acceptance not confirmed');
  const {id} = await response.json();
  if (!id) throw Error('Missing provider reference');
  return id;
}
