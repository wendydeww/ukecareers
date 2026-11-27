/* Shared enums and the team roster. */
const UN = 'Unassigned – Requires Allocation',
  ST = ['Not Started', 'In Progress', 'Pending External Response', 'Blocked', 'Completed'],
  PR = ['High', 'Medium', 'Low'];
const TODAY = new Date().toISOString().slice(0, 10),
  $ = (s) => document.querySelector(s);
// shortcut: team roster is hardcoded, move it to the database if members change mid-year.
const PPL = [
  ['Wendy', 'Vice-Chairperson'],
  ['Ashton', 'Assistant Vice-Chairperson'],
  ['Jonathan', 'Executive Councillor'],
  ['Adam', 'Executive Councillor'],
  ['Sofea', 'Executive Councillor'],
  ['Ronan', 'Executive Councillor'],
  ['Alisha', 'Executive Councillor'],
  ['Yi Lingg', 'Executive Councillor'],
  ['Olivia', 'Executive Councillor'],
  ['Keiff', 'Attaché of SnS'],
  ['Zulaikha', 'Attaché of Treasury'],
  ['Matthew', 'Attaché of Connect'],
  ['Xin Yi', 'Attaché of Connect'],
];
