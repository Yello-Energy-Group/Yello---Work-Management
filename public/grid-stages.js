const stages = [
  ['New Order', 'New Order'],
  ['Urgent', 'Urgent'],
  ['Grid Applied', 'Grid Applied'],
  ['Install Approved', 'Install Done'],
  ['Payment Approved', 'Payment Done'],
  ['Meter Applied', 'Meter Applied'],
  ['Meter Approved', 'Meter Done']
];

// Keep the saved stage keys compatible with existing records and API clients.
export const gridStages = stages.map(([key])=>key);
export const gridStageLabels = stages.map(([,label])=>label);
const labels = new Map(stages);
labels.set('Grid Approved','Grid Applied');

export function gridStage(item) {
  if(item.workflow?.closed&&item.workflow.stage==='Completed')return 'Completed';
  const override = labels.get(item.workflow?.stage);
  if (override) return override;
  const source = item.column_values.status;
  const meter = item.column_values.color_mkzcwk3t;
  if (gridStages.includes(source)) return labels.get(source);
  if (meter === 'Completed' || meter === 'Meter Approved') return 'Meter Done';
  if (meter === 'Applied' || source === 'Meter-Applied Email') return 'Meter Applied';
  if (['Grid - Applied','Grid Approved','Grid Approved - BAT E'].includes(source)) return 'Grid Applied';
  if (!source || source === 'Grid Waiting') return 'New Order';
  return typeof source === 'string' ? source : 'Unclassified';
}
