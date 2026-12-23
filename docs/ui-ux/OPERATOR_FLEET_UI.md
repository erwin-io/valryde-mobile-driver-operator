# Operator fleet mobile UI
Preserve native Ionic/Capacitor, VALRYDE teal, keyboard-accessible controls and scannable mobile lists. References (interaction patterns, not copied layouts or assets):
- [Logistics mobile app design](https://dribbble.com/shots/27150427-Logistics-Mobile-App-Design): status separation and concise fleet identity rows.
- [Fleet management add/detail screens](https://dribbble.com/shots/27124621-Fleet-Management-Flow-Add-Details-Screens): a focused creation workflow and detail summary.
- [Figma mobile UI kit](https://www.figma.com/templates/mobile-ui-kit/): compact navigation hierarchy.
- [Ionic datetime](https://ionicframework.com/docs/api/datetime), [datetime button](https://ionicframework.com/docs/api/datetime-button), [select](https://ionicframework.com/docs/api/select), and [searchbar](https://ionicframework.com/docs/api/searchbar): platform-native components.

## Contract boundaries
Driver linking associates an existing verified driver by email; no email-delivery promise. Membership reads and removal use server-authoritative scoped records; approved vehicles and active groups can receive an official direction assignment. Plate numbers are immutable after creation. GPS installation preferences (contactName, contactPhone, preferredInstallationAt) are separate from Admin scheduledAt; PHT preference is converted to UTC. Route proposals are text-only and do not mutate an official route; withdrawal is server-controlled. An unavailable route-request API is displayed as unavailable, without fabricating an empty directory or success. Existing and new GPS/route contracts need hosted verification with the corresponding API implementation. No link, route or GPS requests in these tests are sent to production.
