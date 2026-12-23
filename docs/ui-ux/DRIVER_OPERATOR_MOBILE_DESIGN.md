# VALRYDE Driver & Operator mobile design and acceptance

The app uses Ionic-native Angular component adapters, Capacitor 8, the existing VALRYDE palette and platform-specific layout. Use documented Ionic controls for forms, dialogs, tabs, validation, date/time, destructive-action confirmation, and progress. Avoid desktop tables and web dashboard controls on phones. MapLibre provides the existing map provider and route/marker rendering; bundled worker path is `maplibre/maplibre-gl-worker.mjs` in both workspaces.

## Reference patterns (inspiration, not reproduction)

- [Driver delivery mobile app](https://dribbble.com/shots/27200970-Logistics-Driver-Delivery-Mobile-App-Design): map-forward route card and expandable detail, large low-distraction actions.
- [Fleet management driver mobile app](https://dribbble.com/shots/27975412-Fleet-Management-Logistics-Driver-Mobile-App): assigned vehicle/route hierarchy and prominent status.
- [Mobile fleet dashboard](https://dribbble.com/shots/27886543-Flatkey-Fleet-Management-Mobile-Responsive-Dashboard-UI-Design): compact metric cards, persistent navigation and scannable status.
- [Logistics mobile app](https://dribbble.com/shots/27150427-Logistics-Mobile-App-Design): fleet list, operations overview and map integration.
- [Figma mobile UI kit](https://www.figma.com/templates/mobile-ui-kit/): layout hierarchy and mobile spacing reference.
- [Ionic components](https://ionicframework.com/docs/components) and [date/time](https://ionicframework.com/docs/api/datetime): supported component behavior, not custom HTML substitutes.

## Acceptance gates

Test actual Ionic application at widths 320, 390 and 430 px with synthetic isolated data for both roles, no horizontal overflow or clipped controls, secure role switch, stale/unknown and no-fix states, restricted scope, confirmations, native picker, map fallback and reconnect. No fabricated telemetry, no unverified road background. Preserve current production bundle hard maximum; use Ionic's supported public component-specific exports instead of broad barrel imports. Device signing, Google/SMTP, and physical GPS acceptance remain separate from fixture tests. No public mobile web hosting.
