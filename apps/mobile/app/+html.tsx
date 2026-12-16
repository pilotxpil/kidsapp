import { ScrollViewStyleReset } from 'expo-router/html';
import type { ReactNode } from 'react';
import { ANDROID_PACKAGE, SITE_URL } from '@kidsapp/shared';

const TITLE = 'KidsQuest: טבלת משימות ופרסים לילדים';
const DESCRIPTION =
  'הילדים עושים משימות בבית ושיעורי בית, צוברים מטבעות ומחליפים אותם בפרסים שאתם בוחרים. חידה, מילה סודית ושיעור קצר בכל יום. בחינם ובעברית, לכיתות א׳–ו׳.';

// This file is web-only and used to configure the root HTML for every
// web page during static rendering.
// The contents of this function only run in Node.js environments and
// do not have access to the DOM or browser APIs.
export default function Root({ children }: { children: ReactNode }) {
  return (
    <html lang="he" dir="rtl">
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no" />

        {/* Link previews (WhatsApp, Facebook, search). Every page shares them: the landing at / is
            what gets shared; the app pages behind it are signed-in screens. */}
        <title>{TITLE}</title>
        <meta name="description" content={DESCRIPTION} />
        <link rel="canonical" href={`${SITE_URL}/`} />
        <meta property="og:type" content="website" />
        <meta property="og:site_name" content="KidsQuest" />
        <meta property="og:locale" content="he_IL" />
        <meta property="og:url" content={`${SITE_URL}/`} />
        <meta property="og:title" content={TITLE} />
        <meta property="og:description" content={DESCRIPTION} />
        <meta property="og:image" content={`${SITE_URL}/og.jpg`} />
        <meta property="og:image:width" content="1024" />
        <meta property="og:image:height" content="500" />
        <meta property="og:image:alt" content="KidsQuest: משימות קטנות, הרפתקאות גדולות" />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="theme-color" content="#2C8BFF" />

        {/* iPhone has no store app yet: "Add to Home Screen" gives the web app an icon and a full screen. */}
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        <link rel="manifest" href="/manifest.webmanifest" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-title" content="KidsQuest" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />

        {/*
          Disable body scrolling on web. This makes ScrollView components work closer to how they do on native.
          However, body scrolling is often nice to have for mobile web. If you want to enable it, remove this line.
        */}
        <ScrollViewStyleReset />

        {/* Using raw CSS styles as an escape-hatch to ensure the background color never flickers in dark-mode. */}
        <style dangerouslySetInnerHTML={{ __html: responsiveBackground }} />
        {/* Add any additional <head> elements that you want globally available on web... */}
      </head>
      <body>{children}</body>
    </html>
  );
}

const responsiveBackground = `
body {
  background-color: #1a1a1a;
  direction: rtl;
}`;
