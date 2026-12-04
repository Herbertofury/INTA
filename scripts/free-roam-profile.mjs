// The slot numbers match the sculptures in the pinned social plaza model.
export const socialLinks = [
  {slot: 0, name: 'X', url: 'https://x.com/INTAServices', align: 'right'},
  {slot: 1, name: 'Bluesky', url: 'https://bsky.app/profile/intaservices.bsky.social', align: 'right'},
  {slot: 2, name: 'YouTube', url: 'https://www.youtube.com/@INTAComputerServices', align: 'right'},
  {slot: 3, name: 'Mail', modal: 'inta-mail', align: 'right'},
  {slot: 4, name: 'Twitch', url: 'https://www.twitch.tv/intacomputerservices', align: 'right'},
  {slot: 5, name: 'GitHub', url: 'https://github.com/Herbertofury/INTA', align: 'right'},
  {slot: 6, name: 'LinkedIn', url: 'https://www.linkedin.com/in/inta-computer-services-523211454/', align: 'left'},
  {slot: 7, name: 'Discord', url: 'https://discord.gg/68YN6HgHQ', align: 'left'},
];

export const mailAddresses = [
  'intacomputerservices@gmail.com',
  'herberto.sanchez@hotmail.com',
  'stealth.sanchez@hotmail.com',
];

// Each named track comes from the authored lane and establishes the year at
// its starting point. Offsets are measured along that lane toward the plaza.
export const milestones = [
  {year: 1996, title: 'The beginning', description: 'Herbert was born.',
    plate: ['1996 · THE BEGINNING', 'HERBERT WAS BORN'], track: 'careerHetic'},
  {year: 2002, title: 'Game modding', description: 'Herbert began modding games.',
    plate: ['2002 · GAME MODDING', 'CUSTOMIZING GAMES'], track: 'careerUzik'},
  {year: 2005, title: 'Computer repair', description: 'He began learning to repair computer hardware and troubleshoot software.',
    plate: ['2005 · PC REPAIR', 'HARDWARE & SOFTWARE'], track: 'careerIRLTeacher', offset: 1.4},
  {year: 2006, yearLabel: 'c. 2006', title: 'Making music', description: 'Around age 10, Herbert started making music with MTV Music Maker and later moved to FL Studio.',
    plate: ['c. 2006 · MAKING MUSIC', 'MTV MUSIC MAKER', 'LATER: FL STUDIO'], track: 'careerImmersiveGarden'},
  {year: 2015, title: 'Joined INTA Computer Services', description: 'He began working at INTA Computer Services.',
    plate: ['2015 · JOINED INTA', 'COMPUTER SERVICES'], track: 'careerOnlineTeacher'},
  {year: 2026, title: 'Still at INTA', description: 'Herbert continues his work at INTA Computer Services.',
    plate: ['2026 · STILL AT INTA', 'SOCIAL PLAZA AHEAD'], track: 'careerFreelancer', offset: 12.8},
];
