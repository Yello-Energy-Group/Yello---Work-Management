export const gridStages = [
  'New Order', 'Urgent', 'Grid Applied', 'Grid Approved',
  'Install Approved', 'Payment Approved', 'Meter Applied', 'Meter Approved'
];

export function gridStage(item) {
  if (gridStages.includes(item.workflow?.stage)) return item.workflow.stage;
  const source = item.column_values.status;
  const meter = item.column_values.color_mkzcwk3t;
  if (gridStages.includes(source) && source !== 'Grid Approved') return source;
  if (meter === 'Completed' || meter === 'Meter Approved') return 'Meter Approved';
  if (meter === 'Applied' || source === 'Meter-Applied Email') return 'Meter Applied';
  if (source === 'Grid - Applied') return 'Grid Applied';
  if (source === 'Grid Approved' || source === 'Grid Approved - BAT E') return 'Grid Approved';
  if (!source || source === 'Grid Waiting') return 'New Order';
  return typeof source === 'string' ? source : 'Unclassified';
}
