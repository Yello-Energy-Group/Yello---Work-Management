import assert from 'node:assert/strict';
import { sections, centralSections, workflowGroups } from '../public/app.js';

assert.deepEqual(sections.map(section => section.title), ['Sales Management', 'Grid Management', 'Cross Bridge', 'Install Management', 'Payment Management']);
assert.deepEqual(workflowGroups.map(group=>group.children), [['order-management','grid-management','stc-management','meter-management'],['job-crossover-check','job-management/completed','managers-review'],['install-management','rectification-workmode'],['inventory-management','payment-management']]);
assert.deepEqual(sections.filter(section => section.tabs).map(section => [section.title, section.tabs.map(tab => tab.title)]), [
  ['Grid Management', ['Apply Grid Application', 'Apply Net Meter']],
  ['Install Management', ['Front Jobpack', 'Job Schedule', 'Job Booking', 'Allocate Team', 'Partial Install / Install', 'Handover Install']],
  ['Payment Management', ['New Clients', 'Client Ready', 'Outstanding Payment', 'Completed Clients', 'Previous Years']]
]);
assert.equal(new Set(sections.map(section => section.id)).size, sections.length);
assert.deepEqual(centralSections.map(section => section.title), ['Dashboards', 'Reports', 'Activity Logs','Training']);
assert.deepEqual(centralSections.filter(section=>section.tabs).map(section=>section.tabs.map(tab=>tab.title)), [
  ['Systems Dashboard', 'Admin Dashboard', 'Projects Dashboard', 'Accounts Dashboard', 'Company Dashboard'],
  ['Projects Report', 'Admin Report', 'Finance Report', 'Company Report'],
  ['All Logs', '2-Way Logs']
]);
assert.equal(new Set([...centralSections, ...sections].map(section => section.id)).size, 9);
for (const section of [...centralSections, ...sections].filter(section=>section.id!=='install-management')) for (const view of section.tabs || [section]) {
  if(section.id==='payment-management'){
    assert.equal(view.id,view.title.toLowerCase().replaceAll(' ','-'));
    continue;
  }
  if (view.links) {
    assert.ok(view.links.length, `${section.id}/${view.id}: no workspace links`);
    continue;
  }
  if (!['activity-logs','training'].includes(section.id)) for (const key of ['label', 'headline', 'detail', 'area', 'empty', 'emptyDetail', 'noteTitle', 'note']) assert.equal(typeof view[key], 'string', `${section.id}: missing ${key}`);
}
console.log('Shell structure verified, including Dashboards, Reports and Activity Logs views.');
