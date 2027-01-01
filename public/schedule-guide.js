import {teams,electricDays} from './project-plan.js';

export function scheduleGuide(root,showNotes){
  const dialog=document.createElement('dialog');
  dialog.className='grid-dialog ps-guide';
  dialog.setAttribute('aria-labelledby','ps-guide-title');
  const days=n=>electricDays[n].map(i=>['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][i]).join(', ');
  dialog.innerHTML=`
    <header><h2 id="ps-guide-title">How to use Project Job Schedule</h2><button type="button" autofocus>Close</button></header>
    <div class="ps-guide-body">
      <h3>Schedule a job</h3>
      <p><b>From system proposal to booking</b></p>
      <p>Use System Job Schedule to pick a job. Approval sends all its visits to Project Job Schedule with the job details, proposed dates and crew. Check the plan there and adjust it if needed. Lock the schedule when ready, then confirm the date with the client in Job Booking.</p>
      <ol>
        <li><b>Check capacity.</b> Plan four weeks ahead, Monday to Sunday. Filter by year, month and person. Choose <b>Unallocated days</b> to find workers who are free. Open days include assigned workers.</li>
        <li><b>Choose the client.</b> Search by name or filter the proposed visits by date, work type, load and days allowed. Select Edit. If prompted, review and approve the system proposal first.</li>
        <li><b>Check the job.</b> Read the site and equipment details, installation notes, extras and documents. Copy system schedule restores the proposed dates and crew in your draft.</li>
        <li><b>Set the crew.</b> Choose a team or select people individually. A tick means assigned. Use + to add a person. A dash means unavailable. Confirm each day of a multi-day installation. If you change a date or crew, confirm that day again.</li>
        <li><b>Lock, then book.</b> Enter a reason and select Lock schedule. The visit now appears in Confirmed Visits. Use Job Booking to confirm the date with the client within the first two scheduling weeks.</li>
      </ol>
      <details><summary>Teams and allocation rules</summary>
        <div class="ps-team-pair"><p><b>Team A</b>${teams.A.join(' · ')}</p><p><b>Team B</b>${teams.B.join(' · ')}</p></div>
        <ul>
          <li><b>One electrician per site.</b> Matt and Shane normally work ${days('Matt')}. Prioritise them on their available days. Scott covers battery-only work on ${days('Scott')}, up to 12 days per month.</li>
          <li><b>PV and battery.</b> Technicians work on PV. Electricians handle batteries. For multi-day PV work the electrician usually attends on the final day. Check notes for long cable runs, difficult backup runs and large commercial work.</li>
          <li><b>Load.</b> 3 means three technicians. A complex 3+1, 3+2 or 3+3 job needs Anil, Venus and Kush plus one, two or three more technicians. Review any team exception before confirming it.</li>
          <li><b>Cable run</b> requires Anil with Noor or Pritom. <b>Technician rectification</b> requires Anil, Venus or Kush. <b>Electrical rectification</b> goes to Matt or Shane. Use Noor or Pritom for warehouse work.</li>
          <li><b>Blocked days</b> cannot be assigned. Only the Projects Manager can reopen them in Team Availability.</li>
        </ul>
      </details>
      <details><summary>Who does what</summary>
        <p>The Systems Manager releases jobs to Projects. The Projects Coordinator checks the proposal, allocates workers and confirms the booking. The Projects Manager reviews changes and handles exceptions.</p>
        <p>Use List View to check priority. Start with Critical, then High, Normal and Flexible. Check stock and promised dates before locking. Leave jobs on hold until the issue is resolved.</p>
        <p>If weather stops site work, update Team Availability. Check suitable rectification or indoor work before giving a day off. Anil, Venus and Noor can attend the warehouse on rain days.</p>
      </details>
      <details><summary>Changing a schedule</summary>
        <ul>
          <li><b>Unlock</b> to edit a locked job. <b>Rebook</b> removes the current confirmation. Lock the replacement and confirm it with the client again.</li>
          <li><b>Hold</b> pauses an unbooked job. <b>Cancel</b> cancels the allocation and keeps the order. Both release the crew. <b>Resume</b> returns the job for a new proposal.</li>
          <li>Give a reason for every change. After three changes, a manager must authorise another unlock. Dates more than two months old are read-only. A client booking must be rebooked before changing its dates.</li>
        </ul>
      </details>
      <details><summary>Day notes, client notes and activity</summary>
        <p><b>Day notes</b> explain why a working date has no allocated jobs. For example, “Delivery delayed. Crew moved to Friday.” The note belongs to the whole date. It does not block a worker.</p>
        <p><b>Scheduling notes</b> in Edit belong to one client. Record requests such as “Client needs a morning visit.” Open Activity Log for previous dates, crews, notes and reasons. Back to schedule keeps your selections.</p>
        <button type="button" data-notes-link>Show unallocated days</button>
      </details>
      <details><summary>Today’s jobs and OFP totals</summary>
        <p>Today’s Jobs shows locked and booked jobs for today in Sydney across all workers. Select the card again to return to your previous view.</p>
        <p>Select a week to see its visits. Select Month total for the full month or All months for the year. Each job’s OFP is counted once, in the installation week or the week of its final visit.</p>
      </details>
    </div>`;
  root.append(dialog);
  dialog.querySelector('header button').onclick=()=>dialog.close();
  dialog.querySelector('[data-notes-link]').onclick=()=>{dialog.close();showNotes();};
  dialog.onclose=()=>dialog.remove();
  dialog.showModal();
}
