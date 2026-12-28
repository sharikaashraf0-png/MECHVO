import { breakdownTransitions } from './adminMaintenanceData.js';

const status = 'in_progress';
const transitions = breakdownTransitions[status] || [];
console.log('Status:', status);
console.log('Transitions:', JSON.stringify(transitions));
console.log('Has resolved:', transitions.includes('resolved'));

if (!transitions.includes('resolved')) {
  console.error('BUG: Resolved is missing from in_progress transitions!');
  process.exit(1);
} else {
  console.log('OK: Resolved is present in in_progress transitions.');
}