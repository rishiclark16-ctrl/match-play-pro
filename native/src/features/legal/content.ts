/**
 * Legal and support copy, the same words as the web pages. KEEP IN STEP with
 * src/pages/PrivacyPolicy.tsx, TermsOfService.tsx and Support.tsx
 * (content.test.ts fails when the two drift).
 */
export type Item = string | { strong: string; text: string };
export type Block =
  | { p: string; strongLead?: string }
  | { h: string }
  | { list: Item[] }
  | { email: string; lead: string };

export interface LegalSection { title: string; blocks: Block[]; highlight?: boolean }
export interface LegalDoc { title: string; updated: string; sections: LegalSection[] }

export const PRIVACY: LegalDoc = {
  title: 'Privacy Policy',
  updated: 'January 15, 2026',
  sections: [
    { title: '1. Introduction', blocks: [
      { p: 'MATCH Golf ("we," "our," or "us") is committed to protecting your privacy. This Privacy Policy explains how we collect, use, disclose, and safeguard your information when you use our mobile application.' },
    ] },
    { title: '2. Information We Collect', blocks: [
      { h: '2.1 Personal Information' },
      { p: 'When you create an account, we collect:' },
      { list: [
        { strong: 'Email address', text: ' - Used for account authentication and communication' },
        { strong: 'Name', text: ' - Displayed to other players in your rounds' },
        { strong: 'Profile photo', text: ' (optional) - Displayed on your profile and in rounds' },
        { strong: 'Golf handicap index', text: ' (optional) - Used for handicap calculations' },
      ] },
      { h: '2.2 Golf Round Data' },
      { p: 'When you use the app to track golf rounds, we collect:' },
      { list: ['Golf course names and locations', 'Hole-by-hole scores', 'Game configurations (skins, nassau, match play, etc.)', 'Round dates and times', 'Player participation in rounds'] },
      { h: '2.3 Device Permissions' },
      { p: 'With your permission, we may access:' },
      { list: [
        { strong: 'Camera', text: ' - To scan QR codes for joining rounds' },
        { strong: 'Microphone', text: ' - For voice-activated score entry' },
        { strong: 'Contacts', text: ' - To invite friends to rounds (optional)' },
        { strong: 'Photos', text: ' - To set your profile picture (optional)' },
      ] },
    ] },
    { title: '3. How We Use Your Information', blocks: [
      { p: 'We use the collected information to:' },
      { list: ["Provide and maintain the app's functionality", 'Enable real-time score sharing with other players', 'Calculate handicaps and game settlements', 'Send important notifications about your rounds', 'Improve app performance and fix bugs', 'Respond to your support requests'] },
    ] },
    { title: '4. Data Storage and Security', blocks: [
      { p: 'Your data is stored securely using Supabase, a trusted cloud database provider. We implement industry-standard security measures including:' },
      { list: ['Encrypted data transmission (HTTPS/TLS)', 'Secure authentication with JWT tokens', 'Row-level security policies', 'Regular security audits'] },
    ] },
    { title: '5. Data Sharing', blocks: [
      { p: 'We do not sell your personal information. We may share data with:' },
      { list: [
        { strong: 'Other players', text: ' - Your name, scores, and handicap are visible to players in your rounds' },
        { strong: 'Service providers', text: ' - We use Supabase for data storage and Sentry for error tracking' },
        { strong: 'Legal requirements', text: ' - When required by law or to protect our rights' },
      ] },
    ] },
    { title: '6. Your Rights', blocks: [
      { p: 'You have the right to:' },
      { list: [
        { strong: 'Access', text: ' - Request a copy of your personal data' },
        { strong: 'Correction', text: ' - Update or correct your information' },
        { strong: 'Deletion', text: ' - Request deletion of your account and data' },
        { strong: 'Data portability', text: ' - Export your round history' },
        { strong: 'Withdraw consent', text: ' - Revoke permissions at any time' },
      ] },
    ] },
    { title: '7. Data Retention', blocks: [
      { p: 'We retain your data for as long as your account is active. If you delete your account, we will delete your personal information within 30 days, except where retention is required by law.' },
    ] },
    { title: "8. Children's Privacy", blocks: [
      { p: 'MATCH Golf is not intended for children under 13. We do not knowingly collect information from children under 13. If you believe we have collected such information, please contact us.' },
    ] },
    { title: '9. Contact Us', blocks: [
      { lead: 'If you have questions about this Privacy Policy or your data, please contact us at:', email: 'privacy@matchgolf.dev' },
    ] },
  ],
};

export const TERMS: LegalDoc = {
  title: 'Terms of Service',
  updated: 'November 30, 2026',
  sections: [
    { title: '1. Acceptance of Terms', blocks: [
      { p: 'By downloading, installing, or using MATCH Golf ("the App"), you agree to be bound by these Terms of Service. If you do not agree to these terms, do not use the App.' },
    ] },
    { title: '2. Description of Service', blocks: [
      { p: 'MATCH Golf is a mobile application that provides:' },
      { list: ['Real-time golf score tracking', 'Multiplayer round synchronization', 'Golf betting game calculations (skins, nassau, match play, wolf, etc.)', 'Handicap tracking and calculations', 'Voice-activated score entry'] },
    ] },
    { title: '3. Account Registration', blocks: [
      { p: 'To use certain features, you must create an account. You agree to:' },
      { list: ['Provide accurate and complete information', 'Maintain the security of your account credentials', 'Notify us immediately of any unauthorized access', 'Accept responsibility for all activities under your account'] },
    ] },
    { title: '4. User Conduct', blocks: [
      { p: 'You agree not to:' },
      { list: ['Use the App for any illegal purpose', "Interfere with or disrupt the App's functionality", 'Attempt to gain unauthorized access to our systems', 'Impersonate other users or provide false information', 'Use the App to harass, abuse, or harm others', 'Reverse engineer or decompile the App'] },
    ] },
    { title: '5. Betting and Gambling Disclaimer', highlight: true, blocks: [
      { strongLead: 'Important:', p: 'MATCH Golf is a score-tracking and calculation tool only. The App:' },
      { list: ['Does NOT facilitate real money gambling or betting', 'Does NOT process any financial transactions for bets', 'Does NOT verify or enforce payment of any wagers', 'Is intended for friendly games and entertainment purposes only'] },
      { p: "Any financial arrangements between players are solely between those players. MATCH Golf is not responsible for any disputes or losses related to bets or wagers made using the App's calculations. Users are responsible for complying with all applicable gambling laws in their jurisdiction." },
    ] },
    { title: '6. Intellectual Property', blocks: [
      { p: 'The App and its contents, including but not limited to text, graphics, logos, and software, are owned by MATCH Golf and protected by intellectual property laws. You may not copy, modify, or distribute any part of the App without our written consent.' },
    ] },
    { title: '7. User Content', blocks: [
      { p: 'You retain ownership of content you create (scores, round data, profile information). By using the App, you grant us a license to store, display, and process your content as necessary to provide the service.' },
    ] },
    { title: '8. Objectionable Content and Abusive Users', blocks: [
      { p: 'MATCH Golf has no tolerance for objectionable content or abusive users. You may not post messages, comments, names or photos that harass, threaten, demean or sexually target anyone, that are hateful, or that are spam.' },
      { list: ['You can report a message, comment, round or profile from the ⋯ menu next to it', "You can block another user from the same menu or from their profile. You will no longer see their messages, comments or rounds, and they can't send you friend requests or notifications", 'We review reports within 24 hours. We remove content that breaks these rules and remove the accounts of users who post it'] },
    ] },
    { title: '9. Privacy', blocks: [
      { p: 'Your use of the App is also governed by our Privacy Policy, which describes how we collect, use, and protect your information.' },
    ] },
    { title: '10. Disclaimers', blocks: [
      { p: 'THE APP IS PROVIDED "AS IS" WITHOUT WARRANTIES OF ANY KIND. WE DO NOT GUARANTEE:' },
      { list: ['Uninterrupted or error-free operation', 'Accuracy of handicap or game calculations', 'Availability of the service at all times', 'That the App will meet your specific requirements'] },
    ] },
    { title: '11. Limitation of Liability', blocks: [
      { p: 'TO THE MAXIMUM EXTENT PERMITTED BY LAW, MATCH GOLF SHALL NOT BE LIABLE FOR:' },
      { list: ['Any indirect, incidental, or consequential damages', 'Loss of data, profits, or goodwill', 'Damages arising from bets or wagers between users', 'Errors in score calculations or handicap computations'] },
    ] },
    { title: '12. Termination', blocks: [
      { p: 'We may suspend or terminate your access to the App at any time for violation of these terms or for any other reason. You may delete your account at any time through the App settings.' },
    ] },
    { title: '13. Changes to Terms', blocks: [
      { p: 'We may update these Terms of Service from time to time. Continued use of the App after changes constitutes acceptance of the new terms.' },
    ] },
    { title: '14. Contact Us', blocks: [
      { lead: 'For questions about these Terms of Service, please contact us at:', email: 'support@matchgolf.dev' },
    ] },
  ],
};

export const FAQS = [
  { question: 'How do I start a new round?', answer: 'On the home screen, tap "Say the round" and say the course, players and games, or tap "Set up by hand". You can then share the round code or QR code with other players.' },
  { question: "How do I join someone else's round?", answer: 'Go to the Join Round page and either scan the QR code or enter the 6-character round code shared by the round creator.' },
  { question: 'How does handicap scoring work?', answer: "Players receive strokes on holes based on their handicap and the hole's difficulty rating. In match play, the difference between handicaps determines stroke allocation." },
  { question: 'Can I use the app offline?', answer: 'Yes! Scores are saved locally and will sync automatically when you regain internet connection. A status indicator shows your online/offline status.' },
  { question: 'How do I add friends?', answer: "Go to the Friends page and share your friend code, or enter another player's friend code to send them a request." },
  { question: 'What games are supported?', answer: 'MATCH supports Nassau, Skins, Match Play, Best Ball, Wolf, and Stableford scoring formats. You can enable multiple games in a single round.' },
];

export const SUPPORT_EMAIL = 'support@matchgolf.dev';
export const CONTACTS = [
  { title: 'Report a Bug', subtitle: 'Help us improve MATCH', url: 'mailto:bugs@matchgolf.dev?subject=Bug%20Report' },
  { title: 'Feature Request', subtitle: 'Share your ideas', url: 'mailto:feedback@matchgolf.dev?subject=Feature%20Request' },
];

/** Every sentence of a document, for the drift test. */
export function docStrings(doc: LegalDoc): string[] {
  return doc.sections.flatMap(s => [s.title, ...s.blocks.flatMap(b => {
    if ('list' in b) return b.list.map(i => (typeof i === 'string' ? i : `${i.strong}${i.text}`));
    if ('h' in b) return [b.h];
    if ('email' in b) return [b.lead, b.email];
    return [b.strongLead ? `${b.strongLead} ${b.p}` : b.p];
  })]);
}
