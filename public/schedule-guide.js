import {teams,electricDays} from './project-plan.js';

export function scheduleGuide(root,showNotes){
  const dialog=document.createElement('dialog');
  dialog.className='grid-dialog ps-guide';
  dialog.setAttribute('aria-labelledby','ps-guide-title');
  const days=n=>electricDays[n].map(i=>['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][i]).join(', ');
  dialog.innerHTML=`
    <header><h2 id="ps-guide-title">How to use the job schedules</h2><button type="button" autofocus>Close</button></header>
    <div class="ps-guide-body">
      <h3>Schedule a job</h3>
      <p>On System Job Schedule, select a work card to filter by type. Select it again to clear it. <b>Open</b> means a working date with no job on it. <b>Locked</b> means at least one job is on that date, including a system proposal. <b>Blocked</b> means no job and nobody rostered. Sam still needs to lock the job in Projects and confirm the booking with the client.</p>
      <p><b>From system proposal to booking</b></p>
      <p>In System Job Schedule, check Details, select <b>Send to Schedule</b> and confirm once. This sends all its visits to Project Job Schedule with the job details, proposed dates and crew. Check the plan there and adjust it if needed. Lock the schedule when ready, then confirm the date with the client in Job Booking.</p>
      <ol>
        <li><b>Check capacity.</b> Plan four weeks ahead, Monday to Sunday. In Project Job Schedule, filter by year, month and person. Choose <b>Unallocated days</b> to find workers who are free. That worker filter shows roster availability, separate from System date status.</li>
        <li><b>Choose the client.</b> Search by name or filter the proposed visits by date, work type, load and days allowed. Select Edit. If prompted, review and approve the system proposal first.</li>
        <li><b>Check the job.</b> Read the site and equipment details, installation notes, extras and documents. Copy system schedule restores the proposed dates and crew in your draft.</li>
        <li><b>Set the crew.</b> Choose a team or select people individually. A tick means assigned. Use + to add a person. A dash means unavailable. Confirm each day of a multi-day installation. If you change a date or crew, confirm that day again.</li>
        <li><b>Lock, then book.</b> Enter a reason and select Lock schedule. The visit now appears in Confirmed Visits. Use Job Booking to confirm the date with the client within the first two scheduling weeks.</li>
      </ol>
      <details><summary>Projects Explain · Planning and booking rules</summary>
        <h3>Plan the month</h3>
        <ul>
          <li>Start at the Systems Manager’s Cross Bridge release. Give each open job a proposed date. Plan four weeks across both teams. Confirm only weeks 1 and 2 with clients. Keep weeks 3 and 4 tentative.</li>
          <li>Protect commitments and partial returns. For routine work, check full stock at Yello’s warehouse and use the oldest ready order first. Urgent installs can jump the queue. Check promised dates, suburb and stock with the relevant team before locking.</li>
          <li>Plan around 40 DC-coupled or PV + battery jobs per month across both teams together. Aim for $80,000 weekly revenue and check the $320,000 monthly target if a week falls short. OFP cards show balances. Check sales totals separately for revenue.</li>
        </ul>
        <h3>Build the day</h3>
        <p>Schedule up to eight jobs per date across all teams. A worker can visit multiple rectification sites of the same type. Check travel and time on site before locking. Installations, cable runs and warehouse work reserve that person for the day.</p>
        <ul>
          <li>Prefer Matt with Team A and Shane with Team B. Technicians normally work Monday to Friday. Saturday needs a request and manager approval. Keep a team missing Anil or Venus on standard work only.</li>
          <li>Check roof, access, panel removal, double cable runs and re-stringing before treating PV work as standard. Allow about 30 panels per day. Consider 34 only with an early start and good weather. Confirm Days Allowed against the actual job scope.</li>
          <li>Reserve the installation crew first. Group remaining work by date and type. Check nearby urgent fixes, dedicated rectification days, cable runs and warehouse work. Check the Rectification Work board for tasks. Use Day Off in Team Availability when no suitable work remains.</li>
          <li>Use Matt and Shane’s free rostered days for electrical fixes or stock-ready battery jobs before using Scott. Review provisional Scott jobs first and keep client commitments. Scott’s 12 days are a ceiling.</li>
        </ul>
        <h3>When plans change</h3>
        <p>Record the reason, including weather, worker illness, vehicle trouble, traffic, incorrect stock, late start or client delay. Prioritise the original crew for a partial return. Review Monday and Tuesday first for weather recovery, or request Saturday. Flag jobs brought forward for booking.</p>
        <p>Change the schedule only. Check the replacement dates and people, confirm the change, record the reason and notify the Projects Manager. Reconfirm changed bookings with the client. Never alter sales details to make a booking fit.</p>
      </details>
      <details><summary>10 booking examples · What Sam should do</summary>
        <ol>
          <li><b>30 panels, clear access.</b> Allow one day, 3+0. Try Matt with Team A. Check stock and the other jobs that day before locking.</li>
          <li><b>6.6 kW on terracotta.</b> With normal access and no removal or extra cable work, mark Complex. Allow one day with Venus, Kush and Noor, preferably with Shane.</li>
          <li><b>15 kW, single-storey terracotta.</b> Plan one day with 3+1. Check the other two workers for suitable work. Anil is already assigned, so a separate cable run must wait.</li>
          <li><b>15 kW and 20 panels to remove.</b> Allow one day with 3+2. Confirm roof access and removal scope. Check the remaining worker’s skills before allocating other work.</li>
          <li><b>20 kW complex PV.</b> Start with 3+3 for one day if site conditions allow. All six technicians are committed. If the scope calls for 3+4, request a seventh qualified person or review the duration.</li>
          <li><b>30 kW over three days.</b> Reserve PV technicians for all three visits. Put Matt on the final day unless the electrical notes require more. Check electrical fixes or battery-only jobs for his two free days.</li>
          <li><b>New build.</b> Book Anil and Pritom or Noor for a cable run first. Put installation on a later date. Confirm both visits with the client when each enters the booking window.</li>
          <li><b>Matt has an opening.</b> Check urgent electrical fixes and a stock-ready battery job proposed for Scott. If moving the battery job preserves the client’s date, review and confirm the reassignment. No PV technicians are needed.</li>
          <li><b>Rain interrupts installation.</b> Record partial completion and the reason. Check the same crew’s next Monday or Tuesday. Move tentative work first. Ask the manager about Saturday or indoor work for Anil, Venus and Noor.</li>
          <li><b>Client cannot attend.</b> Use Rebook for a confirmed visit. Check nearby jobs to fill the gap. Offer the next suitable date with stock and crew available, record the change, lock and reconfirm.</li>
        </ol>
      </details>
      <details><summary>Teams and allocation rules</summary>
        <div class="ps-team-pair"><p><b>Team A</b>${teams.A.join(' · ')}</p><p><b>Team B</b>${teams.B.join(' · ')}</p></div>
        <ul>
          <li><b>One electrician per site.</b> Matt and Shane normally work ${days('Matt')}. Prioritise them on their available days. Scott covers battery-only work on ${days('Scott')}, up to 12 days per month.</li>
          <li><b>PV and battery.</b> Technicians work on PV. Electricians handle batteries. For multi-day PV work the electrician usually attends on the final day. Check notes for long cable runs, difficult backup runs and large commercial work.</li>
          <li><b>Load.</b> 3+0 means three technicians. A combined crew uses Anil, Venus and Kush plus the extra people shown after the +. Noor and Pritom are helpers. A 3+4 load needs seven technicians. With six on the roster, escalate for extra capacity before locking. Electricians are counted separately. Review any team exception before confirming it.</li>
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
        <p>On System Job Schedule, selecting a week clears filters and shows Monday through Sunday, including empty dates. Weekly totals cover all seven days. Month total counts only dates in that month. Select Month total for the full month or All months for the year. Each job’s OFP is counted once, in the installation week or the week of its final visit.</p>
      </details>
    </div>`;
  root.append(dialog);
  dialog.querySelector('header button').onclick=()=>dialog.close();
  const notes=dialog.querySelector('[data-notes-link]');
  if(showNotes)notes.onclick=()=>{dialog.close();showNotes();};
  else notes.remove();
  dialog.onclose=()=>dialog.remove();
  dialog.showModal();
}
