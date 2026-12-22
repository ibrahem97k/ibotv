import type { ChannelCategory, Language, SubscriptionStatus } from '../shared/tvTypes.ts';

export interface TvTranslations {
  brand: string;
  adminPortal: string;
  backToTv: string;
  deviceCodeLabel: string;
  copyCode: string;
  copied: string;
  waitingActivationTitle: string;
  waitingActivationDesc: string;
  expiredTitle: string;
  expiredDesc: string;
  suspendedTitle: string;
  suspendedDesc: string;
  requestNameLabel: string;
  requestNamePlaceholder: string;
  deviceTypeLabel: string;
  deviceMobile: string;
  deviceTv: string;
  deviceDesktop: string;
  sendRequest: string;
  requestSent: string;
  instantReadyNote: string;
  connectionLost: string;
  contactActivateTitle: string;
  contactActivateDesc: string;
  sendWhatsappBtn: string;
  sendSmsBtn: string;
  callNowBtn: string;
  copyPhoneBtn: string;
  phoneCopied: string;
  channelsSyncedNotice: string;
  supportFooterLabel: string;
  allCategories: string;
  searchChannels: string;
  liveBadge: string;
  noChannelsFound: string;
  channelError: string;
  retry: string;
  fullscreen: string;
  prevChannel: string;
  nextChannel: string;
  subscriptionActive: string;
  expiresLabel: string;
  remainingLabel: string;
  // Admin auth
  adminLoginTitle: string;
  adminSetupTitle: string;
  adminSetupDesc: string;
  usernameLabel: string;
  passwordLabel: string;
  confirmPasswordLabel: string;
  signInBtn: string;
  claimAdminBtn: string;
  signOutBtn: string;
  invalidCredentials: string;
  passwordsMismatch: string;
  // Admin tabs
  tabPending: string;
  tabSubscriptions: string;
  tabChannels: string;
  statTotalSubs: string;
  statActiveSubs: string;
  statOnlineDevices: string;
  statOnlineVisitors: string;
  statWatchingNow: string;
  statWaitingOnline: string;
  watchingLabel: string;
  statTotalChannels: string;
  // Admin actions
  activateNow: string;
  addSubscription: string;
  customerName: string;
  phoneOptional: string;
  planLabel: string;
  notesOptional: string;
  createSubBtn: string;
  extendLabel: string;
  suspendBtn: string;
  resumeBtn: string;
  deleteBtn: string;
  searchSubs: string;
  filterAll: string;
  onlineLabel: string;
  offlineLabel: string;
  noDevicesYet: string;
  noSubsYet: string;
  // Channels admin
  addChannel: string;
  editChannel: string;
  channelName: string;
  channelNumber: string;
  streamUrlLabel: string;
  logoUrlOptional: string;
  categoryLabel: string;
  qualityLabel: string;
  saveBtn: string;
  cancelBtn: string;
  importM3uTitle: string;
  importM3uDesc: string;
  importM3uBtn: string;
  activeToggle: string;
  hiddenToggle: string;
  tvRemoteHint: string;
  channelListOverlayTitle: string;
  okListBtn: string;
  closeOverlayHint: string;
  // Sources (M3U / Xtream / Forever)
  tabSources: string;
  sourceM3u: string;
  sourceXtream: string;
  sourceForever: string;
  sourceDirect: string;
  sourceNameLabel: string;
  sourceNamePlaceholder: string;
  m3uModeFile: string;
  m3uModeUrl: string;
  m3uModeText: string;
  m3uUploadLabel: string;
  m3uUploadHint: string;
  m3uUrlLabel: string;
  m3uFileSelected: string;
  m3uDetectedCount: string;
  m3uReadError: string;
  xtreamTitle: string;
  xtreamDesc: string;
  xtreamServerLabel: string;
  xtreamUserLabel: string;
  xtreamPassLabel: string;
  xtreamConnectBtn: string;
  foreverTitle: string;
  foreverDesc: string;
  foreverHostLabel: string;
  foreverPortLabel: string;
  foreverCodeLabel: string;
  foreverExpiryOptional: string;
  foreverBridgeUrlOptional: string;
  foreverBridgeNote: string;
  foreverSaveBtn: string;
  savedSourcesTitle: string;
  noSourcesYet: string;
  syncNowBtn: string;
  channelsCountLabel: string;
  sourceStatusConnected: string;
  sourceStatusPending: string;
  sourceStatusError: string;
  lastSyncedLabel: string;
  deleteSourceConfirm: string;
  categories: Record<ChannelCategory, string>;
  statuses: Record<SubscriptionStatus | 'none', string>;
}

export const TV_TRANSLATIONS: Record<Language, TvTranslations> = {
  ckb: {
    brand: 'IBO IPTV4K',
    adminPortal: 'پانێڵی ئەدمین',
    backToTv: 'گەڕانەوە بۆ تیڤی',
    deviceCodeLabel: 'کۆدی ئامێرەکەت',
    copyCode: 'کۆپی کردنی کۆد',
    copied: 'کۆپی کرا',
    waitingActivationTitle: 'ئامێرەکەت چاوەڕێی چالاککردنە',
    waitingActivationDesc: 'ئەم کۆدە بدە بە ئەدمین بۆ ئەوەی ئیشتراکت بۆ چالاک بکات؛ هەرکە چالاک کرا ڕاستەوخۆ کەنالەکان دەکرێنەوە.',
    expiredTitle: 'ماوەی ئیشتراکەکەت کۆتایی هاتووە',
    expiredDesc: 'تکایە پەیوەندی بە ئەدمینەوە بکە بۆ نوێکردنەوەی ئیشتراکەکەت و ناردنی کۆدی ئامێرەکەت.',
    suspendedTitle: 'ئەم ئامێرە ڕاگیراوە',
    suspendedDesc: 'بۆ کردنەوەی دووبارە تکایە پەیوەندی بە ئەدمینەوە بکە.',
    requestNameLabel: 'ناوی تۆ (بۆ ناسینەوەی ئاسان لای ئەدمین)',
    requestNamePlaceholder: 'وەک: ئەحمەد یان ژووری میوان',
    deviceTypeLabel: 'جۆری ئامێر',
    deviceMobile: 'مۆبایل',
    deviceTv: 'سمارت تیڤی',
    deviceDesktop: 'کۆمپیوتەر',
    sendRequest: 'ناردنی داواکاری چالاککردن',
    requestSent: 'داواکارییەکەت نێردرا، چاوەڕێی چالاککردنی ئەدمین بە',
    instantReadyNote: 'چالاککردنی ڕاستەوخۆ · پێویست بە نوێکردنەوەی پەڕە ناکات',
    connectionLost: 'پەیوەندی پچڕا، هەوڵی بەستنەوە دەدرێت...',
    contactActivateTitle: 'بۆ چالاککردنی ئامێرەکەت نامە بنێرە بۆ:',
    contactActivateDesc: 'کۆدی ئامێرەکەت لەگەڵ نامەکە بە شێوەی خۆکار دەنێردرێت.',
    sendWhatsappBtn: 'واتسئاپ',
    sendSmsBtn: 'نامەی SMS',
    callNowBtn: 'پەیوەندی',
    copyPhoneBtn: 'کۆپی ژمارە',
    phoneCopied: 'ژمارە کۆپی کرا',
    channelsSyncedNotice: 'لیستی کەنالەکان ڕاستەوخۆ نوێکرایەوە',
    supportFooterLabel: 'بۆ ئیشتراک و چالاککردن یان نوێکردنەوە نامە بنێرە بۆ:',
    allCategories: 'هەموویان',
    searchChannels: 'گەڕان بۆ کەنال...',
    liveBadge: 'ڕاستەوخۆ',
    noChannelsFound: 'هیچ کەنالێک نەدۆزرایەوە',
    channelError: 'لێدانی ئەم کەنالە کێشەی تێدایە یان سەرچاوەکە ناچالاکە',
    retry: 'دووبارە هەوڵبدەرەوە',
    fullscreen: 'پڕشاشە',
    prevChannel: 'کەنالی پێشوو',
    nextChannel: 'کەنالی داهاتوو',
    subscriptionActive: 'ئیشتراک چالاکە',
    expiresLabel: 'کۆتایی',
    remainingLabel: 'ماوە',
    adminLoginTitle: 'چوونە ژوورەوەی ئەدمین',
    adminSetupTitle: 'ڕێکخستنی هەژماری ئەدمین',
    adminSetupDesc: 'تکایە ناوی بەکارهێنەر و وشەی نهێنیی خۆت دیاری بکە بۆ قفڵکردن و پاراستنی پانێڵی ئەدمین.',
    usernameLabel: 'ناوی بەکارهێنەر (Username)',
    passwordLabel: 'وشەی نهێنی (Password)',
    confirmPasswordLabel: 'دووبارەکردنەوەی وشەی نهێنی',
    signInBtn: 'چوونە ژوورەوە',
    claimAdminBtn: 'پاشەکەوتکردن و چوونە ژوورەوە',
    signOutBtn: 'دەرچوون',
    invalidCredentials: 'ناوی بەکارهێنەر یان وشەی نهێنی هەڵەیە',
    passwordsMismatch: 'هەردوو وشەی نهێنی وەک یەک نین',
    tabPending: 'ئامێرە بەستراوەکان',
    tabSubscriptions: 'ئیشتراکەکان',
    tabChannels: 'کەنالەکان',
    statTotalSubs: 'کۆی ئیشتراکەکان',
    statActiveSubs: 'چالاک',
    statOnlineDevices: 'ئامێری سەر هێڵ',
    statOnlineVisitors: 'لەسەر سایت ئێستا',
    statWatchingNow: 'سەیری کەنال دەکەن',
    statWaitingOnline: 'چاوەڕێی چالاککردن',
    watchingLabel: 'سەیری دەکات',
    statTotalChannels: 'کەنالەکان',
    activateNow: 'چالاککردن',
    addSubscription: 'ئیشتراکی نوێ',
    customerName: 'ناوی بەشداربوو',
    phoneOptional: 'ژمارە مۆبایل (ئارەزوومەندانە)',
    planLabel: 'جۆری ئیشتراک',
    notesOptional: 'تێبینی (ئارەزوومەندانە)',
    createSubBtn: 'چالاککردن و ناردن',
    extendLabel: 'نوێکردنەوە',
    suspendBtn: 'ڕاگرتن',
    resumeBtn: 'چالاککردنەوە',
    deleteBtn: 'سڕینەوە',
    searchSubs: 'گەڕان بە ناو یان کۆد...',
    filterAll: 'هەموو',
    onlineLabel: 'لەسەر هێڵ',
    offlineLabel: 'دەرەوەی هێڵ',
    noDevicesYet: 'هێشتا هیچ ئامێرێک بەستراو نییە. هەرکەسێک سایتەکە بکاتەوە لێرە دەردەکەوێت.',
    noSubsYet: 'هێشتا هیچ ئیشتراکێک دروست نەکراوە.',
    addChannel: 'زیادکردنی کەنال',
    editChannel: 'دەستکاریکردنی کەنال',
    channelName: 'ناوی کەنال',
    channelNumber: 'ژمارە',
    streamUrlLabel: 'لینکی پەخش (.m3u8 یان .mp4)',
    logoUrlOptional: 'لینکی لۆگۆ (ئارەزوومەندانە)',
    categoryLabel: 'بەش',
    qualityLabel: 'کوالێتی',
    saveBtn: 'پاشەکەوتکردن',
    cancelBtn: 'پاشگەزبوونەوە',
    importM3uTitle: 'هاوردەکردنی لیستی M3U',
    importM3uDesc: 'دەقی لیستی M3U لێرە دابنێ بۆ زیادکردنی دەیان کەنال بە یەک کلیک.',
    importM3uBtn: 'هاوردەکردنی کەنالەکان',
    activeToggle: 'چالاک',
    hiddenToggle: 'شاراوە',
    tvRemoteHint: 'OK بۆ لیستی کەنالەکان · ↑↓ یان CH± بۆ گۆڕینی یەک لەدوای یەک · F بۆ پڕشاشە',
    channelListOverlayTitle: 'لیستی کەنالەکان',
    okListBtn: 'کەنالەکان (OK)',
    closeOverlayHint: 'OK بۆ لێدان · Back بۆ داخستن',
    tabSources: 'سەرچاوەکان (M3U / Xtream / Forever)',
    sourceM3u: 'M3U',
    sourceXtream: 'Xtream',
    sourceForever: 'Forever',
    sourceDirect: 'ڕاستەوخۆ',
    sourceNameLabel: 'ناوی سەرچاوە',
    sourceNamePlaceholder: 'وەک: پاکێجی کوردی',
    m3uModeFile: 'بارکردنی فایل',
    m3uModeUrl: 'لینکی M3U',
    m3uModeText: 'دانانی دەق',
    m3uUploadLabel: 'فایلی .m3u یان .m3u8 هەڵبژێرە یان ڕاکێشە ئێرە',
    m3uUploadHint: 'فایلەکانی .m3u و .m3u8 و .txt پشتگیری دەکرێن (تا ٤ مێگابایت)',
    m3uUrlLabel: 'لینکی لیستی M3U (http/https)',
    m3uFileSelected: 'فایلی هەڵبژێردراو',
    m3uDetectedCount: 'کەنال دۆزرایەوە',
    m3uReadError: 'خوێندنەوەی فایلەکە سەرکەوتوو نەبوو',
    xtreamTitle: 'بەستنەوەی Xtream Codes',
    xtreamDesc: 'ناونیشانی سێرڤەر و یوزەر و پاسۆرد دابنێ بۆ هێنانی کەنالە ڕاستەوخۆکان.',
    xtreamServerLabel: 'سێرڤەری Xtream (Host URL)',
    xtreamUserLabel: 'ناوی بەکارهێنەر',
    xtreamPassLabel: 'وشەی نهێنی',
    xtreamConnectBtn: 'بەستنەوە و هێنانی کەنالەکان',
    foreverTitle: 'بەشی سێرڤەری Forever',
    foreverDesc: 'زانیارییەکانی Forever و کۆدی ئامێرەکە پاشەکەوت بکە؛ ئەگەر لینکی یان فایلی M3U هەبێت دەتوانیت ڕاستەوخۆ کەنالەکان بۆ مۆبایل و سمارت تیڤی بخەیتە کار.',
    foreverHostLabel: 'ناونیشان / IP سێرڤەر (ئارەزوومەندانە)',
    foreverPortLabel: 'پۆرت (ئارەزوومەندانە)',
    foreverCodeLabel: 'کۆدی چالاککردن / Serial',
    foreverExpiryOptional: 'بەرواری بەسەرچوون (ئارەزوومەندانە)',
    foreverBridgeUrlOptional: 'لینکی M3U بۆ پەخش لە براوزەر (ئارەزوومەندانە)',
    foreverBridgeNote: 'تێبینی: کۆدە تایبەتەکانی Forever IKS تەنها لە ڕیسێڤەردا کار دەکەن؛ بۆ پەخشکردن لە مۆبایل و سمارت تیڤی پێویستە لینکی M3U یان فایلی M3U یان Xtream پێوە ببەسترێت.',
    foreverSaveBtn: 'پاشەکەوتکردنی Forever',
    savedSourcesTitle: 'سەرچاوە پاشەکەوتکراوەکان',
    noSourcesYet: 'هێشتا هیچ سەرچاوەیەکی M3U یان Xtream یان Forever زیاد نەکراوە.',
    syncNowBtn: 'نوێکردنەوە',
    channelsCountLabel: 'کەنال',
    sourceStatusConnected: 'بەستراوە',
    sourceStatusPending: 'پاشەکەوتکراوە',
    sourceStatusError: 'هەڵە',
    lastSyncedLabel: 'دواین نوێکردنەوە',
    deleteSourceConfirm: 'ئەم سەرچاوەیە و کەنالەکانی بسڕدرێنەوە؟',
    categories: {
      kurdish: 'کوردی',
      news: 'هەواڵ',
      sports: 'وەرزش',
      movies: 'فیلم',
      kids: 'منداڵان',
      general: 'گشتی',
    },
    statuses: {
      none: 'چاوەڕوان',
      active: 'چالاک',
      expired: 'بەسەرچوو',
      suspended: 'ڕاگیراو',
    },
  },
  en: {
    brand: 'IBO IPTV4K',
    adminPortal: 'Admin Panel',
    backToTv: 'Back to TV',
    deviceCodeLabel: 'Your Device Code',
    copyCode: 'Copy Code',
    copied: 'Copied',
    waitingActivationTitle: 'Waiting for Activation',
    waitingActivationDesc: 'Send this device code to the administrator to activate your plan. Channels unlock automatically the moment your device is enabled.',
    expiredTitle: 'Subscription Expired',
    expiredDesc: 'Your subscription period has ended. Share your device code with the admin to renew.',
    suspendedTitle: 'Device Suspended',
    suspendedDesc: 'Access for this device has been paused. Contact the administrator to resume.',
    requestNameLabel: 'Your Name (helps admin identify your device)',
    requestNamePlaceholder: 'e.g. Ahmad or Living Room TV',
    deviceTypeLabel: 'Device Type',
    deviceMobile: 'Mobile',
    deviceTv: 'Smart TV',
    deviceDesktop: 'Desktop',
    sendRequest: 'Send Activation Request',
    requestSent: 'Request sent — waiting for admin activation',
    instantReadyNote: 'Instant unlock · No refresh required',
    connectionLost: 'Connection lost, reconnecting...',
    contactActivateTitle: 'Message this number to activate your device:',
    contactActivateDesc: 'Your device code is attached automatically to the message.',
    sendWhatsappBtn: 'WhatsApp',
    sendSmsBtn: 'SMS',
    callNowBtn: 'Call',
    copyPhoneBtn: 'Copy Number',
    phoneCopied: 'Number Copied',
    channelsSyncedNotice: 'Channel list updated live',
    supportFooterLabel: 'For subscription, activation, or renewal message:',
    allCategories: 'All',
    searchChannels: 'Search channels...',
    liveBadge: 'LIVE',
    noChannelsFound: 'No channels match your filter',
    channelError: 'Unable to play this stream right now',
    retry: 'Retry',
    fullscreen: 'Fullscreen',
    prevChannel: 'Previous',
    nextChannel: 'Next',
    subscriptionActive: 'Active Plan',
    expiresLabel: 'Expires',
    remainingLabel: 'Remaining',
    adminLoginTitle: 'Admin Sign In',
    adminSetupTitle: 'Set Up Admin Account',
    adminSetupDesc: 'Choose your administrator username and password to secure your TV subscription panel.',
    usernameLabel: 'Username',
    passwordLabel: 'Password',
    confirmPasswordLabel: 'Confirm Password',
    signInBtn: 'Sign In',
    claimAdminBtn: 'Save & Enter Panel',
    signOutBtn: 'Sign Out',
    invalidCredentials: 'Invalid username or password',
    passwordsMismatch: 'Passwords do not match',
    tabPending: 'Live Devices',
    tabSubscriptions: 'Subscriptions',
    tabChannels: 'Channels',
    statTotalSubs: 'Total Subscriptions',
    statActiveSubs: 'Active',
    statOnlineDevices: 'Devices Online',
    statOnlineVisitors: 'On Site Now',
    statWatchingNow: 'Watching Now',
    statWaitingOnline: 'Waiting Approval',
    watchingLabel: 'Watching',
    statTotalChannels: 'Channels',
    activateNow: 'Activate',
    addSubscription: 'New Subscription',
    customerName: 'Customer Name',
    phoneOptional: 'Phone (optional)',
    planLabel: 'Subscription Plan',
    notesOptional: 'Notes (optional)',
    createSubBtn: 'Activate Device',
    extendLabel: 'Renew / Extend',
    suspendBtn: 'Suspend',
    resumeBtn: 'Resume',
    deleteBtn: 'Delete',
    searchSubs: 'Search by name or device code...',
    filterAll: 'All',
    onlineLabel: 'Online',
    offlineLabel: 'Offline',
    noDevicesYet: 'No devices connected yet. Any phone or TV opening the app appears here live.',
    noSubsYet: 'No subscriptions created yet.',
    addChannel: 'Add Channel',
    editChannel: 'Edit Channel',
    channelName: 'Channel Name',
    channelNumber: 'No.',
    streamUrlLabel: 'Stream URL (.m3u8 or .mp4)',
    logoUrlOptional: 'Logo URL (optional)',
    categoryLabel: 'Category',
    qualityLabel: 'Quality',
    saveBtn: 'Save',
    cancelBtn: 'Cancel',
    importM3uTitle: 'Import M3U Playlist',
    importM3uDesc: 'Paste an #EXTM3U playlist to add multiple channels in one click.',
    importM3uBtn: 'Import Channels',
    activeToggle: 'Active',
    hiddenToggle: 'Hidden',
    tvRemoteHint: 'OK for channel list · ↑↓ or CH± to zap one by one · F for fullscreen',
    channelListOverlayTitle: 'Channel List',
    okListBtn: 'Channels (OK)',
    closeOverlayHint: 'OK to watch · Back to close',
    tabSources: 'Sources (M3U / Xtream / Forever)',
    sourceM3u: 'M3U',
    sourceXtream: 'Xtream',
    sourceForever: 'Forever',
    sourceDirect: 'Direct',
    sourceNameLabel: 'Source Name',
    sourceNamePlaceholder: 'e.g. Kurdish Package',
    m3uModeFile: 'Upload File',
    m3uModeUrl: 'M3U URL',
    m3uModeText: 'Paste Text',
    m3uUploadLabel: 'Choose or drop an .m3u / .m3u8 file here',
    m3uUploadHint: 'Supports .m3u, .m3u8, and .txt playlists (up to 4 MB)',
    m3uUrlLabel: 'M3U Playlist URL (http/https)',
    m3uFileSelected: 'Selected file',
    m3uDetectedCount: 'channels detected',
    m3uReadError: 'Failed to read playlist file',
    xtreamTitle: 'Connect Xtream Codes',
    xtreamDesc: 'Enter your Xtream server URL, username, and password to sync live channels automatically.',
    xtreamServerLabel: 'Xtream Server URL',
    xtreamUserLabel: 'Username',
    xtreamPassLabel: 'Password',
    xtreamConnectBtn: 'Connect & Sync Channels',
    foreverTitle: 'Forever Server Section',
    foreverDesc: 'Store your Forever server profile and receiver code. Attach an optional M3U link or file to stream channels on mobile and Smart TV.',
    foreverHostLabel: 'Server Host / IP (optional)',
    foreverPortLabel: 'Port (optional)',
    foreverCodeLabel: 'Activation Code / Serial',
    foreverExpiryOptional: 'Expiry Date (optional)',
    foreverBridgeUrlOptional: 'M3U Playback Bridge URL (optional)',
    foreverBridgeNote: 'Note: Proprietary Forever IKS codes only decrypt on compatible hardware receivers. To play live channels in web browsers or Smart TVs, attach an M3U URL, upload an M3U file, or connect via Xtream.',
    foreverSaveBtn: 'Save Forever Profile',
    savedSourcesTitle: 'Saved Sources',
    noSourcesYet: 'No M3U, Xtream, or Forever sources added yet.',
    syncNowBtn: 'Sync',
    channelsCountLabel: 'channels',
    sourceStatusConnected: 'Connected',
    sourceStatusPending: 'Saved',
    sourceStatusError: 'Error',
    lastSyncedLabel: 'Last synced',
    deleteSourceConfirm: 'Delete this source and its imported channels?',
    categories: {
      kurdish: 'Kurdish',
      news: 'News',
      sports: 'Sports',
      movies: 'Movies',
      kids: 'Kids',
      general: 'General',
    },
    statuses: {
      none: 'Pending',
      active: 'Active',
      expired: 'Expired',
      suspended: 'Suspended',
    },
  },
};
