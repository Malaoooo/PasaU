// English is the source locale. Keep form values, user names, listings and conversations in their original language.
(()=>{
  if(localStorage.getItem('pasau-language')!=='fil')return;
  document.documentElement.lang='fil';
  const phrases=new Map(`Shop|Mamili
Marketplace|Pamilihan
Free & swaps|Libre at palitan
Free & Swaps|Libre at palitan
Saved|Naka-save
Sell|Magbenta
an item|ng item
Sell an item|Magbenta ng item
List an item|Mag-post ng item
List it now|I-post na
Chats|Mga chat
Messages|Mga mensahe
Profile|Propil
Your profile|Iyong propil
Your listings|Mga post mo
Profile settings|Mga setting ng propil
Menu|Menu
Dashboard|Buod
Checklist|Listahan
Semester checklist|Listahan sa semestre
Safety & privacy|Kaligtasan at privacy
Safety|Kaligtasan
My deals|Mga transaksyon ko
Saved searches|Mga naka-save na paghahanap
Save search|I-save ang paghahanap
Recently viewed|Kamakailang tiningnan
Request your school|Idagdag ang paaralan mo
Notifications|Mga abiso
Accessibility|Pagiging naa-access
Log out|Mag-log out
Log in|Mag-log in
Log in to PasaU|Mag-log in sa PasaU
Create account|Gumawa ng account
Sign up|Magrehistro
Forgot password?|Nakalimutan ang password?
Back to log in|Bumalik sa pag-log in
Log in with an email code instead|Gumamit ng code sa email
Code from your email|Code mula sa email
Send a new code|Magpadala ulit ng code
Pass it on to the|Ipasa sa
next batch.|susunod na batch.
Buy, swap, or give away school essentials across Baguio.|Bumili, makipagpalitan o mamigay ng gamit sa pag-aaral sa Baguio.
Search campus listings|Maghanap sa campus
Search PE shirts, textbooks, calculators…|Maghanap ng PE shirt, libro, calculator…
Search|Hanapin
Skip to main content|Lumaktaw sa pangunahing nilalaman
Search items…|Maghanap…
Search books, uniforms, and more…|Maghanap ng libro, uniporme at iba pa…
+ Compare|+ Ihambing
✓ Selected|✓ Napili
Newest first|Pinakabago muna
More from other Baguio campuses|Iba pa mula sa mga campus sa Baguio
Students who might be looking for something you have.|Mga estudyanteng maaaring naghahanap ng gamit na mayroon ka.
One of your listings might be it|Maaaring isa sa mga post mo ang hinahanap
You got something like it on PasaU|Nakakuha ka na ng katulad nito sa PasaU
Your post|Post mo
Your listing|Post mo
Send as a match|Ipadala bilang tugma
New password|Bagong password
Type it again|Ilagay muli
Change password|Palitan ang password
Choose your school…|Piliin ang paaralan…
Choose your course…|Piliin ang kurso…
Other (not listed)|Iba pa (wala sa listahan)
Other (type it)|Iba pa (ilagay dito)
1st year|Unang taon
2nd year|Ikalawang taon
3rd year|Ikatlong taon
4th year|Ikaapat na taon
5th year|Ikalimang taon
Graduate|Nakapagtapos na
Set up two-step login|Ihanda ang dalawang hakbang sa pag-log in
Add a second step to logging in: after your password, you type a 6-digit code from an app like Google Authenticator or Microsoft Authenticator. Someone who learns your password still can’t get in.|Pagkatapos ng password, maglagay ng anim na numerong code mula sa Google Authenticator o Microsoft Authenticator para sa dagdag na proteksyon.
Show my course and year level to other students|Ipakita sa iba ang kurso at taon ko
Only logged-in students can see profiles. Your email is never shown.|Mga naka-log in na estudyante lang ang makakakita ng propil. Nakatago ang email mo.
Track reports, download your data or delete your account|Subaybayan ang mga ulat, i-download ang datos o burahin ang account
Your confirmed school email matches your campus.|Tugma sa campus ang kumpirmadong email mo.
Changing your school resets verification. Select the badge to learn more.|Kapag nagpalit ng paaralan, kailangan mong magpaberipika muli. Piliin ang badge para sa detalye.
You haven’t blocked anyone.|Wala ka pang na-block.
Manage saved searches|Pamahalaan ang mga naka-save na paghahanap
Your place in line|Puwesto mo sa pila
Interest in your listings: chats, reservations, people joining the line|Interes sa mga post mo, mga chat, reserbasyon at pagpila
Availability and price increases for saved items|Pagkakaroon at pagtaas ng presyo ng mga naka-save na item
Preview only. This tab never contacts a push provider.|Demo lamang. Walang ipapadalang abiso sa device.
Uses the categories above. In-app alerts stay available during quiet hours.|Gamit ang mga napiling kategorya sa itaas. Makikita pa rin ang mga abiso sa app kahit tahimik ang device.
Interested|Interesado
Sent|Naipadala
Received|Natanggap
buying|bumibili
selling|nagbebenta
Seller’s counteroffer|Tawad ng nagbebenta
Offer received|Natanggap ang alok
Swap offer|Alok na palitan
Counteroffer|Bagong tawad
Available listings|Mga aktibong post
Completed transactions|Mga natapos na transaksyon
Cancelled|Nakansela
Verification requests|Mga hiling na beripikasyon
Messages sent|Mga naipadalang mensahe
Active students listed, requested, messaged or traded in the last 30 days. Savings compare recorded original prices with confirmed handover prices.|Aktibo ang mga nag-post, humiling, nagpadala ng mensahe o nakipagtransaksyon sa nakaraang 30 araw. Inihambing ang orihinal at huling presyo para tantiyahin ang natipid.
All campuses|Lahat ng campus
Any campus|Kahit saang campus
Choose your campus|Piliin ang campus
All items|Lahat
Books|Mga libro
Uniforms|Mga uniporme
Supplies|Mga gamit
School supplies|Gamit sa paaralan
Lab & art|Lab at sining
Lab & art supplies|Gamit sa lab at sining
Electronics|Elektronika
Dorm|Dorm
Dorm & living|Gamit sa dorm
Others|Iba pa
Browse listings|Tingnan ang mga item
Filter by category|Salain ayon sa kategorya
Filters|Mga filter
Apply filters|Ilapat ang mga filter
Clear filters|Alisin ang mga filter
Clear all|Alisin lahat
Clear history|Burahin ang kasaysayan
Clear|Burahin
Sort|Ayusin
Newest|Pinakabago
Oldest|Pinakaluma
Price: low to high|Presyo mula mababa
Price: high to low|Presyo mula mataas
For you|Para sa iyo
Free|Libre
Swap|Palitan
Swaps|Mga palitan
See all free|Lahat ng libre
See all swaps|Lahat ng palitan
Can't find it? Try PasaMatch.|Wala ang kailangan mo? Subukan ang PasaMatch.
How to pick up an item|Paano kunin ang item
School not on the list?|Wala ba sa listahan ang paaralan mo?
Compare|Ihambing
Compare listings|Paghambingin ang mga item
Remove|Alisin
See all|Tingnan lahat
Try again|Subukan muli
Loading…|Naglo-load…
Loading listings…|Kinukuha ang mga item…
Back|Bumalik
Next|Susunod
Previous|Nakaraan
Close|Isara
Done|Tapos
Cancel|Kanselahin
Save|I-save
Save changes|I-save ang pagbabago
Change|Palitan
Edit|I-edit
Share|Ibahagi
Copy link|Kopyahin ang link
View listing|Tingnan ang item
Seller|Nagbebenta
Buyer|Mamimili
You|Ikaw
Title|Pamagat
Description|Paglalarawan
Photos (up to 5, 5 MB each)|Mga larawan (hanggang 5, tig-5 MB)
Category|Kategorya
Condition|Kondisyon
Size|Sukat
Price|Presyo
Price (₱)|Presyo (₱)
Original price (₱)|Orihinal na presyo (₱)
Choose…|Pumili…
New|Bago
Like new|Parang bago
Used|Gamit na
Worn|Luma
Optional|Opsyonal
Give away free|Ipamigay
Sell as a bundle|Ibenta bilang set
One price, one reservation. Only include items you are selling together. Do not list them separately.|Isang presyo at reserbasyon para sa buong set. Huwag i-post nang hiwalay ang mga kasama sa set.
+ Add component|+ Magdagdag sa set
Item name|Pangalan ng item
Individual price|Presyo ng isa
Sold together|Isang set
Post listing|I-post ang item
Remove listing|Alisin ang post
Course|Kurso
Course code|Code ng kurso
Course code (optional)|Code ng kurso (opsyonal)
Course tags help classmates find it|Gamitin ang kurso para mas madaling makita ng mga kaklase
Year level|Taon sa kolehiyo
Pickup|Kuhanan
Pickup spot|Lugar ng pagkikita
Date and time|Petsa at oras
Available|Mabibili
Availability|Pagkakaroon
Reserved|Nakareserba
Sold|Nabenta
Reserve|Ireserba
Join queue|Pumila
Leave queue|Umalis sa pila
My listings|Mga item ko
Make an offer|Magbigay ng alok
Send offer|Ipadala ang alok
Open offers|Mga bukas na alok
Decline|Tanggihan
Accept|Tanggapin
Counter|Tumawad
Withdraw|Bawiin
Message seller|Mensahe sa nagbebenta
Report this listing or seller|Iulat ang post o nagbebenta
Report a problem|Mag-ulat ng problema
Report about|Tungkol sa
This listing|Ang post na ito
The seller|Ang nagbebenta
Reason|Dahilan
Details|Mga detalye
Send report|Ipadala ang ulat
My reports|Mga ulat ko
Report a no-show|Iulat ang hindi pagsipot
View evidence|Tingnan ang ebidensya
Also block this student|I-block din ang estudyanteng ito
Message|Mensahe
Type a message…|Sumulat ng mensahe…
Send|Ipadala
Send a photo|Magpadala ng larawan
View meetup →|Tingnan ang pagkikita →
Meetup|Pagkikita
Meetups|Mga pagkikita
Campus meetup|Pagkikita sa campus
Confirmed meetup|Kumpirmadong pagkikita
Meetup confirmed|Kumpirmado ang pagkikita
Meetup proposal|Mungkahing pagkikita
Propose meetup|Magmungkahi ng pagkikita
Accept meetup|Tanggapin ang pagkikita
Cancel meetup|Kanselahin ang pagkikita
Plan meetup|Planuhin ang pagkikita
Open handover|Buksan ang pagpasa
Add to calendar|Idagdag sa kalendaryo
Send a quick update|Magpadala ng balita
On my way|Papunta na ako
I’m here|Narito na ako
Running late|Male-late ako
Handover code|Code sa pagpasa
Reservations & meetups|Mga reserbasyon at pagkikita
History & receipts|Kasaysayan at mga resibo
Looking for something specific?|May hinahanap ka ba?
Describe what you need. We’ll show you matching listings and ask students who might have it, including upperclassmen in your course.|Ilarawan ang kailangan mo. Ipapakita namin ang mga tugma at magtatanong sa mga estudyanteng maaaring mayroon nito, pati sa mas mataas na taon sa kurso mo.
How PasaMatch works|Paano gumagana ang PasaMatch
What are you looking for?|Ano ang hinahanap mo?
What do you need?|Ano ang kailangan mo?
Any category|Kahit anong kategorya
Max price (₱)|Hanggang magkano (₱)
Find a match|Maghanap ng tugma
See matches|Tingnan ang mga tugma
Hide matches|Itago ang mga tugma
Mark fulfilled|Nakuha ko na
Fulfilled|Nakuha na
I have this|Mayroon ako nito
Your Looking For posts|Mga hinahanap mo
PasaMatch asked you|Tanong ng PasaMatch
Listed now|Mga tugmang item
Students PasaMatch asked|Mga tinanong ng PasaMatch
Same campus|Parehong campus
Within budget|Pasok sa badyet
Title match|Tugma ang pamagat
Listings|Mga post
Looking For|Hinahanap
History|Kasaysayan
Vouches|Mga rekomendasyon
Family|Pamilya
Settings|Mga setting
Add a photo|Magdagdag ng larawan
Verified|Beripikado
✓ Verified|✓ Beripikado
Verified student|Beripikadong estudyante
Your campus at a glance|Balita sa campus mo
Picked for you|Pinili para sa iyo
Popular on campus|Patok sa campus
Trending on campus|Patok sa campus
Most saved this week|Madalas i-save ngayong linggo
What students need|Kailangan ng mga estudyante
Item or course code|Gamit o code ng kurso
Search open requests|Maghanap sa mga kahilingan
Post an item|Mag-post ng item
Drafts autosave on this device.|Awtomatikong sine-save ang draft sa device na ito.
Students are looking for|Hinahanap ng mga estudyante
Shopping checklist|Listahan ng bibilhin
My semester|Semestre ko
SEMESTER CHECKLIST|LISTAHAN SA SEMESTRE
Plan my budget →|Planuhin ang badyet →
+ Add an item|+ Magdagdag ng item
Item|Gamit
Budget (₱)|Badyet (₱)
Paid (₱)|Binayaran (₱)
Actual cost|Aktuwal na halaga
Progress|Katayuan
Acquired|Nakuha na
Match found|May tugma
Looking for|Hinahanap
Ask PasaMatch|Magtanong sa PasaMatch
Add item|Idagdag
Edit progress|Baguhin ang katayuan
Edit profile|I-edit ang propil
Full name|Buong pangalan
School|Paaralan
Save profile|I-save ang propil
Password|Password
Two-step login|Dalawang hakbang sa pag-log in
App preferences|Mga kagustuhan sa app
Language|Wika
Low-data mode|Tipid-data
Install PasaU|I-install ang PasaU
Clear offline listings|Burahin ang mga offline na item
Use fewer photos in the catalog and compress listing uploads more. This setting applies on this device.|Bawasan ang mga larawan at paliitin ang mga ia-upload sa device na ito.
Push notifications|Mga abiso sa device
Quiet hours (Manila)|Oras na tahimik (Maynila)
From|Mula
Until|Hanggang
Enable push notifications|Buksan ang mga abiso
Save push settings|I-save ang mga abiso
Turn off push|Patayin ang mga abiso
Enable demo alerts|Buksan ang mga abiso sa demo
New messages|Mga bagong mensahe
Price drops on saved items|Pagbaba ng presyo ng mga naka-save
New listings matching saved searches|Mga bagong tugma sa paghahanap
Looking For matches and replies|Mga tugma at sagot sa hinahanap
Meetups and reminders|Mga pagkikita at paalala
Privacy|Pagkapribado
Blocked people|Mga naka-block
Your data|Iyong datos
Download my data|I-download ang datos ko
Delete account|Burahin ang account
Admin dashboard|Dashboard ng admin
Overview|Buod
Reports|Mga ulat
Review reports|Suriin ang mga ulat
Active|Aktibo
Closed|Sarado
All|Lahat
Start review|Simulan ang pagsusuri
Resolve|Lutasin
Dismiss|Ibasura
Users|Mga gumagamit
Transactions|Mga transaksyon
Pickup spots|Mga lugar ng pagkikita
Verification|Beripikasyon
CAMPUS IMPACT|EPEKTO SA CAMPUS
Active students|Mga aktibong estudyante
Available items|Mga makukuhang item
Most requested|Pinakahinahanap
Open reports|Mga bukas na ulat
Students|Mga estudyante
Alerts|Mga abiso
Parents and guardians|Mga magulang at tagapag-alaga
Family dashboard|Buod para sa pamilya
Add another student|Magdagdag ng estudyante
Suggest other times →|Magmungkahi ng ibang oras →
Change sent. Your current appointment is still confirmed.|Naipadala ang mungkahi. Tuloy pa rin ang unang usapan.
Manage listings|Pamahalaan ang mga post
Browse listings|Tingnan ang mga post
Pickup options available. Open the listing to review the times.|Buksan ang post para makita ang mga mungkahing oras.
Meetup proposed. It’s in your chat too.|Naipadala ang mungkahing pagkikita. Makikita rin ito sa chat.
Meetup confirmed|Kumpirmado ang pagkikita
Open handover|Tingnan ang pagpasa
Propose meetup|Magmungkahi ng pagkikita
No listings match these filters.|Walang post na tumutugma sa mga filter.
Try another year level or price range, or clear the filters.|Subukan ang ibang taon o presyo, o alisin ang mga filter.
Tap the heart on a listing to keep it here.|Pindutin ang puso sa isang post upang ma-save ito rito.
Nothing saved yet.|Wala pang naka-save.
Show all listings|Ipakita lahat ng post
Include other campuses|Isama ang ibang kampus
Try including nearby campuses.|Subukang isama ang mga kalapit na kampus.
No listings yet.|Wala pang post.
You can vouch after a completed handover together.|Maaari kang magrekomenda pagkatapos ng kumpirmadong pagpasa.
How these work|Paano ito gumagana
Gathering data|Nangangalap pa ng datos
Typical reply|Karaniwang oras ng pagsagot
Completion|Natapos
What students need|Mga kailangan ng mga estudyante
Unable to connect.|Hindi makakonekta.
The link is unavailable.|Hindi magamit ang link.
Estimated savings|Tantiyang natipid
Saved searches|Mga naka-save na paghahanap
History & receipts|Kasaysayan at mga resibo
Back online|May koneksyon na
Keep your current listing?|Panatilihin ang post?
Bought|Binili
Completed|Natapos
Swapped|Ipinagpalit
Meetup set|May usapan na
Bought from|Binili mula kay
Got for free|Nakuha nang libre
Got for free from|Libreng natanggap mula kay
Gave away|Ipinamigay
Gave away to|Ibinigay kay
Sold to|Ibinenta kay
Swapped with|Nakipagpalitan kay
Log in to see profiles.|Mag-log in para makita ang mga propil.
This profile isn’t available.|Hindi makikita ang propil na ito.
Couldn’t load this profile.|Hindi mabuksan ang propil.
Report or block|Iulat o i-block
Photos must be 2 MB or smaller.|Hanggang 2 MB lang ang larawan.
Uploading photo…|Ina-upload ang larawan…
Photo updated|Na-update ang larawan
✓ You vouched|✓ Inirekomenda mo
Take it back|Bawiin
Vouch removed|Binawi ang rekomendasyon
Thanks! Your vouch is on their profile.|Salamat! Nasa propil na nila ang rekomendasyon mo.
Vouch for this student|Irekomenda ang estudyanteng ito
Interested people|Mga interesado
Status|Katayuan
Still available?|Mayroon pa ba?
Enter a name and whole peso price for at least two items.|Ilagay ang pangalan at presyo sa buong piso ng dalawa o higit pang gamit.
Bundle price exceeds the individual prices.|Mas mataas ang presyo ng pakete kaysa sa kabuuan ng mga indibidwal na presyo.
No activity yet.|Wala pang aktibidad.
Checking verification…|Sinusuri ang beripikasyon…
This badge was verified before the current campus checks.|Naberipika ang badge na ito bago ipinatupad ang kasalukuyang pagsusuri ng campus.
Seller activity is temporarily unavailable.|Pansamantalang hindi makita ang aktibidad ng nagbebenta.
Choose a PNG, JPEG or WebP up to 1.5 MB.|Pumili ng PNG, JPEG o WebP na hanggang 1.5 MB.
This image could not be opened. Choose another file.|Hindi mabuksan ang larawan. Pumili ng ibang file.
Couldn’t read this image.|Hindi mabasa ang larawan.
What happened? Leave out codes and contact details.|Ano ang nangyari? Huwag isama ang mga code o detalye sa pakikipag-ugnayan.
Only you and PasaU reviewers can see this report. We won’t identify you to the other student.|Ikaw at ang mga tagasuri ng PasaU lang ang makakakita ng ulat na ito. Hindi namin sasabihin sa kabilang estudyante kung sino ka.
No-show reporting opens at the confirmed meetup time.|Maaaring mag-ulat ng hindi pagsipot sa napagkasunduang oras.
PNG, JPEG or WebP up to 1.5 MB. Hide names, numbers and handover codes before uploading.|PNG, JPEG o WebP hanggang 1.5 MB. Takpan ang mga pangalan, numero at code bago mag-upload.
Choose a reason.|Pumili ng dahilan.
The PasaU team will review your report. You can follow its status in Safety.|Susuriin ng PasaU ang ulat mo. Makikita ang katayuan sa Kaligtasan.
Student blocked.|Na-block ang estudyante.
Image unavailable.|Hindi makuha ang larawan.
Loading reports…|Kinukuha ang mga ulat…
No reports yet. Open a listing, student profile or deal to report a problem.|Wala pang ulat. Buksan ang post, propil o transaksyon para mag-ulat ng problema.
Export unavailable. Try again.|Hindi ma-download ang datos. Subukang muli.
Looking…|Naghahanap…
Sent to you|Ipinadala sa iyo
Nothing listed yet. We’ll notify you the moment a listing fits.|Wala pang tugma. Aabisuhan ka namin kapag mayroon na.
They got a notification. You’ll get one when someone replies.|Naabisuhan na sila. Aabisuhan ka rin kapag may sumagot.
Request fulfilled. Match alerts stopped.|Nakuha mo na ang kailangan. Huminto na ang mga abiso.
Looking For post removed|Inalis ang post na Hinahanap
Couldn’t load Looking For posts.|Hindi makuha ang mga post na Hinahanap.
No Looking For posts yet.|Wala pang post na Hinahanap.
No Looking For posts.|Walang post na Hinahanap.
Sent. They’ll get a notification with your listing.|Naipadala na. Aabisuhan sila tungkol sa post mo.
Not listed yet? List it now|Wala pa sa mga post mo? I-post na
Send one of your listings to the student who posted this. They’ll get a notification.|Magpadala ng isa sa mga post mo sa estudyante. Makakatanggap siya ng abiso.
This request is closed.|Sarado na ang kahilingang ito.
Log in first|Mag-log in muna
Course code, e.g. CHEM 101|Code ng kurso, hal. CHEM 101
Couldn’t load your campus. Please try again.|Hindi makuha ang kampus mo. Subukang muli.
e.g. PE shirt, size M|Hal. PE shirt, laki M
e.g. Calculator or lab gown, size S|Hal. calculator o lab gown, laki S
Anything a buyer should know|Mga dapat malaman ng bibili
Type the course|Ilagay ang kurso
e.g. CHEM 101|Hal. CHEM 101
Discard draft|Burahin ang draft
Draft discarded|Nabura na ang draft
Up to 5 photos in total.|Hanggang 5 larawan lang.
Reopen the editor with the original account.|Buksan muli ang editor gamit ang orihinal na account.
Add at least one photo.|Magdagdag ng kahit isang larawan.
Each photo must be 5 MB or smaller.|Hanggang 5 MB ang bawat larawan.
Add a title.|Maglagay ng pamagat.
Choose a category.|Pumili ng kategorya.
Choose the condition.|Piliin ang kondisyon.
Enter a price of at least ₱1 in whole pesos.|Ilagay ang presyo sa buong piso mula ₱1 pataas.
Enter the original price in whole pesos, or leave it blank.|Ilagay ang orihinal na presyo sa buong piso o hayaang blangko.
Say what you want in exchange.|Sabihin ang gusto mong kapalit.
Posted, but the local draft could not be cleared.|Na-post na. Hindi nabura ang draft sa device.
This listing is no longer available.|Hindi na makukuha ang gamit na ito.
People in line|Mga nakapila
Nobody in line yet.|Wala pang nakapila.
You blocked this seller, so their listings and messages are hidden from you.|Na-block mo ang nagbebenta kaya nakatago ang mga post at mensahe niya.
Loading your listings…|Kinukuha ang mga post mo…
Offer a swap|Mag-alok ng palitan
Send swap offer|Ipadala ang alok na palitan
Post a listing first to offer it|Mag-post muna ng gamit para maialok ito
No offers yet.|Wala pang alok.
6-digit code from the buyer|Anim na digit na code mula sa bumili
Confirm handover|Kumpirmahin ang pagpasa
Manage notification settings|Ayusin ang mga abiso
No conversations yet. Open a listing in the shop and tap Message seller.|Wala pang usapan. Buksan ang isang post at pindutin ang Mensahe sa nagbebenta.
Write a message|Magsulat ng mensahe
Suggest a meetup time|Magmungkahi ng oras ng pagkikita
Send suggestion|Ipadala ang mungkahi
No messages yet. Say hi or use a quick reply.|Wala pang mensahe. Bumati o gumamit ng mabilis na sagot.
Cancelled or replaced by a newer suggestion|Kinansela o pinalitan ng bagong mungkahi
Handover complete|Naipasa na
Accept this time|Tanggapin ang oras
Buyer’s 6-digit code|Anim na digit na code ng bumili
Log in to see your messages.|Mag-log in para makita ang mga mensahe.
New message|Bagong mensahe
No chats yet.|Wala pang chat.
Open a listing and tap Message seller to start one.|Buksan ang post at pindutin ang Mensahe sa nagbebenta.
6-digit code|Anim na digit na code
Before you meet|Bago magkita
Passed on to the next batch.|Naipasa sa susunod na batch.
Pick a pickup spot and time on campus.|Pumili ng lugar at oras ng pagkikita sa kampus.
No messages yet. Say hi.|Wala pang mensahe. Bumati ka muna.
Renewed. It’s back at the top of Newest.|Na-renew na at nasa itaas muli ng mga pinakabagong post.
Listing deleted|Nabura ang post
Choose Sold again to confirm. Everyone in line will be told it’s gone.|Piliin muli ang Nabenta para kumpirmahin. Aabisuhan ang lahat ng nakapila.
Open PasaMatch|Buksan ang PasaMatch
No replies yet|Wala pang sagot
Removed from Saved|Inalis sa mga naka-save
Listing removed|Tinanggal ang post
Nothing here yet.|Wala pa rito.
No vouches yet.|Wala pang rekomendasyon.
No one is linked yet.|Wala pang nakaugnay.
Couldn’t load your family settings.|Hindi makuha ang mga setting ng pamilya.
Unlinked. They’ve been told.|Inalis na sa mga nakaugnay. Naabisuhan na sila.
Type your school’s name|Ilagay ang pangalan ng paaralan
Type your course|Ilagay ang kurso
At least 8 characters|Hindi bababa sa 8 karakter
Two-step login is off|Naka-off ang dalawang hakbang na pag-log in
More profile sections|Iba pang bahagi ng propil
Course starter kits|Panimulang gamit sa kurso
Course starter kits →|Panimulang gamit sa kurso →
My impact →|Naipasa at natipid ko →
Marketplace insights →|Mga hinahanap sa kampus →
Start with|Simulan sa
Starter kit|Panimulang gamit
My checklist|Listahan ko
Create a kit|Bumuo ng listahan
Shared kit|Ibinahaging listahan
Shared by a student. Review the items before adding them.|Ibinahagi ng estudyante. Suriin muna ang mga gamit bago idagdag.
Review up to 12 checklist items before sharing.|Suriin ang hanggang 12 gamit bago ibahagi ang listahan.
Student-made example. Check your class requirements before buying.|Halimbawa ng listahan. Alamin muna ang mga kailangan sa klase bago bumili.
Build a kit for your class.|Gumawa ng listahan para sa klase.
Program|Programa
Item name|Pangalan ng gamit
Remove kit item|Alisin sa listahan
+ Add kit item|+ Magdagdag ng gamit
Share kit|Ibahagi ang listahan
Add to checklist|Idagdag sa listahan
The link includes only the program, year, item names, course codes and budgets shown here. Save the link to reuse this kit.|Kasama lang sa link ang programa, taon, mga gamit, code ng kurso at badyet na makikita rito. I-save ang link para magamit muli ang listahan.
Already on your checklist.|Nasa listahan mo na ang mga ito.
Invalid kit link. Showing an example.|Hindi wasto ang link. Halimbawa muna ang ipinapakita.
Enter a program, year and 1–12 named items with whole peso budgets.|Ilagay ang programa, taon, at 1–12 gamit na may badyet sa buong piso.
Linked reservation →|Tingnan ang reserbasyon →
MY IMPACT|NAIPASA AT NATIPID KO
Est. saved|Tantiyang natipid
Earned|Kinita
Given away|Ipinamigay
Passed on|Naipasa
Confirmed handovers only. Savings use recorded original prices and exclude swaps.|Mga kumpirmadong pagpasa lang. Batay sa orihinal na presyo ang natipid. Hindi kasali ang palitan.
Pass it on again|Ipasa muli
Check the details, choose its condition now and add your own photos.|Suriin ang detalye, piliin ang kasalukuyang kondisyon at idagdag ang sarili mong mga larawan.
Share storefront|Ibahagi ang tindahan
My storefront|Tindahan ko
Storefront →|Tindahan →
Preview storefront|Tingnan ang tindahan
Storefront|Tindahan
No available items right now.|Walang makukuhang gamit sa ngayon.
Link copied.|Nakopya ang link.
Marketplace insights|Mga hinahanap sa kampus
Requests by campus|Mga kahilingan bawat kampus
Requested here or anywhere|Hinahanap dito o sa kahit saang kampus
Sale prices|Presyo ng mga nabenta
90 days|90 araw
Ranges appear after five confirmed single-item sales from three sellers in a campus category.|Makikita ang saklaw ng presyo kapag may limang kumpirmadong benta ng tig-isang gamit mula sa tatlong nagbebenta sa kategoryang ito sa kampus.
Browse requests →|Tingnan ang mga kahilingan →
Demand campus|Kampus na titingnan
No open requests yet.|Wala pang kahilingan.
Insights unavailable.|Hindi makuha ang datos.
Edition, size or model|Edisyon, laki o modelo
Pickup options|Mga oras ng pagkikita
Review pickup options|Suriin ang mga oras
Proposed change|Iminungkahing pagbabago
Your original appointment stays confirmed until a new time is accepted.|Tuloy ang unang usapan hanggang tanggapin ang bagong oras.
Waiting for a reply|Naghihintay ng sagot
Withdraw options|Bawiin ang mga mungkahi
Decline options|Tanggihan ang mga mungkahi
Confirm|Kumpirmahin
Alternative time|Ibang oras
Remove time|Alisin ang oras
+ Another time|+ Ibang oras
Schedule changed|Nagbago ang oras
Options closed.|Isinara ang mga mungkahi.
Suggest another time or place|Magmungkahi ng ibang oras o lugar
Suggest another time|Magmungkahi ng ibang oras
Date and time|Petsa at oras
Pick a date and time.|Pumili ng petsa at oras.
Pick a time in the future.|Pumili ng oras na hindi pa lumilipas.
Choose distinct future times and a pickup spot.|Pumili ng magkakaibang oras sa hinaharap at lugar ng pagkikita.
The schedule changed. Refresh and try again.|Nagbago ang oras. I-refresh at subukang muli.
Choose two different times.|Pumili ng dalawang magkaibang oras.
Push delivery has not been configured. In-app alerts still work.|Hindi pa nakaayos ang push. Makikita pa rin ang mga abiso sa app.
Push is unavailable on this browser. Check your installation.|Hindi magagamit ang push sa browser na ito. Suriin ang pag-install ng app.
Notifications are off in your browser settings.|Naka-off ang mga abiso sa browser mo.
Confirm a meetup|Kumpirmahin ang pagkikita
Cancel this meetup|Kanselahin ang pagkikita
Confirmed by both|Kinumpirma ng dalawa
Campus meetup|Pagkikita sa kampus
Pick a time within the next year.|Pumili ng oras sa loob ng isang taon.
Check the item first, then read this code to the seller. No code, no sale.|Suriin muna ang gamit bago sabihin ang code sa nagbebenta. Kailangan ang code para matuloy ang bentahan.
When you hand it over, type the code the buyer reads to you. No code, no sale.|Kapag ipinasa na ang gamit, ilagay ang code mula sa bumili. Kailangan ang code para matuloy ang bentahan.
Refresh|I-refresh
View offline listings|Tingnan ang naka-save na mga gamit
Checking the queue…|Sinusuri ang pila…
Loading seller…|Kinukuha ang detalye ng nagbebenta…
Loading|Naglo-load
Couldn’t load your history.|Hindi mabuksan ang iyong kasaysayan.
Couldn’t load listings.|Hindi makuha ang mga post.
Couldn’t load listings. Check your connection.|Hindi makuha ang mga post. Suriin ang koneksyon.
No transactions yet.|Wala pang transaksyon.
Reservations, swaps and completed handovers show up here.|Dito makikita ang mga reserbasyon, palitan at naipasang gamit.
No listings right now.|Wala pang mga post.
Check back later.|Balikan ito mamaya.
You haven’t listed anything yet.|Wala ka pang nai-post.
Sell, swap or give away something you’ve outgrown.|Ibenta, ipagpalit o ipamigay ang gamit na hindi mo na kailangan.
Pass it on to the next batch.|Ipasa sa susunod na batch.
Back out|Bawiin ang reserbasyon
Release reservation|Kanselahin ang reserbasyon
Reservation released|Kinansela ang reserbasyon
This reservation is no longer active.|Hindi na aktibo ang reserbasyong ito.
The reservation changed. Refresh and try again.|Nagbago ang reserbasyon. I-refresh at subukang muli.
You claimed this|Nakuha mo na ito
Reserved for you|Nakareserba para sa iyo
Post listing|I-post ang gamit
Change time|Baguhin ang oras
Where this deal is|Kalagayan ng transaksyon
No open offers|Walang alok
Receipt|Resibo
Download receipt|I-download ang resibo
Safety tips|Mga paalala sa kaligtasan
Report this listing or seller|Iulat ang post o nagbebenta
Edit progress|Baguhin ang katayuan
No code, no sale.|Kailangan ang code para matuloy ang bentahan.
Pre-pilot ended.|Tapos na ang paunang pagsubok.
New accounts and posts are paused.|Pansamantalang sarado ang mga bagong account at post.`.split('\n').map(s=>s.split('|')));
  const patterns=[
    [/^Search (.+) listings…$/,'Maghanap sa $1…'],[/^Compare (.+)$/,'Ihambing ang $1'],[/^For you at (.+)$/,'Para sa iyo sa $1'],
    [/^(\d+) listings?$/,'$1 post'],[/^(\d+) active$/,'$1 aktibo'],[/^(\d+) open offers?$/,'$1 bukas na alok'],
    [/^(\d+) in line$/,'$1 nakapila'],[/^(\d+) completed deals?$/,'$1 natapos na transaksyon'],[/^(\d+) vouches$/,'$1 rekomendasyon'],
    [/^Member since (.+)$/,'Kasapi mula $1'],[/^Signed in as (.+)$/,'Naka-log in bilang $1'],
    [/^(\d+) handovers with original prices. Swaps excluded.$/,'$1 pagpasa na may orihinal na presyo. Hindi kasama ang palitan.'],
    [/^Posted (.+)$/,'Nai-post noong $1'],[/^(\w+) first$/,'$1 muna'],[/^Receiving$/,'Tatanggap'],[/^Passing on$/,'Magpapasa'],
    [/^Swap for (.+)$/,'Kapalit ng $1'],[/^Wants: (.+)$/,'Hinahanap ang $1'],
    [/^Hi, (.+)!$/,'Kumusta, $1!'],[/^(\d+) offers? needs? a reply$/,'May $1 alok na dapat sagutin'],
    [/^([\d /]+) acquired$/,'$1 nakuha na'],[/^Budget (₱.*)$/,'Badyet $1'],[/^Spent (₱.*)$/,'Nagamit $1'],
    [/^(₱[\d,]+) left$/,'Natitirang $1'],[/^Up to (₱.*)$/,'Hanggang $1'],[/^Reserve at (₱.*)$/,'Ireserba sa $1'],
    [/^Matches for (.*)$/,'Mga tugma para sa $1'],[/^Listings at (.*)$/,'Mga post sa $1'],
    [/^Looking For right now(.*)$/,'Mga hinahanap ngayon$1'],[/^Course · /,'Kurso · '],
    [/^Pickup spot at (.*)$/,'Lugar ng pagkikita sa $1'],[/^(\d+) items reused$/,'$1 gamit ang muling ginamit'],
    [/^(\d+) open requests$/,'$1 bukas na kahilingan'],[/^(\d+) confirmed handovers$/,'$1 kumpirmadong pagpasa'],
    [/^(₱[\d,]+) estimated savings$/,'Tinatayang natipid na $1'],[/^(\d+) views$/,'$1 pagtingin']
  ];
  function translate(text){
    return text.split(' · ').map(s=>{
      if(phrases.has(s))return phrases.get(s);
      for(const [rule,value] of patterns)if(rule.test(s))return s.replace(rule,value);
      return s;
    }).join(' · ');
  }
  const skip='script,style,svg,textarea,[contenteditable],[translate=no],.term-name,.p-title,.name,.p-who h1:not(:has(.verified)),.bubble,.msg,.convo-txt,.dock-msg,.dock-last,.dock-convo-top b,.term-item b,.msg-body,.trust-case>p:not(.trust-hint)';
  function update(n){
    if(n.nodeType===3){
      const s=n.nodeValue.trim(),p=n.parentElement;
      if(!s||!p||p.closest(skip))return;
      const fil=translate(s);
      if(fil!==s){
        if(p.tagName==='OPTION'&&!p.hasAttribute('value'))p.value=p.textContent;
        n.nodeValue=n.nodeValue.replace(s,()=>fil);
      }
    }else if(n.nodeType===1&&!n.matches('script,style,svg,textarea,[translate=no]')){
      for(const attr of ['placeholder','aria-label','title']){
        const v=n.getAttribute(attr);if(v&&translate(v)!==v)n.setAttribute(attr,translate(v));
      }
      for(const c of n.childNodes)update(c);
    }
  }
  update(document.body);
  new MutationObserver(rows=>{
    for(const r of rows)if(r.type==='childList'){for(const n of r.addedNodes)update(n);}else if(r.type==='attributes'){
      const value=r.target.getAttribute(r.attributeName);
      if(value&&translate(value)!==value)r.target.setAttribute(r.attributeName,translate(value));
    }else update(r.target);
  }).observe(document.body,{subtree:true,characterData:true,childList:true,attributes:true,attributeFilter:['placeholder','aria-label','title']});
})();
