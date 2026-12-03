# นำ MSC Virtual Office ขึ้นเว็บจริงบน Cloudflare (ฟรี)

เมื่อทำครบ จะได้เว็บที่ใครมีลิงก์ก็เข้าได้ มีครบทุกอย่างเหมือนเว็บเดิม คือ
ผู้เล่นหลายคนเห็นกันและแชตกันได้ แต้มบันทึกถาวร มีหน้า Admin และไฟล์ PDF นโยบาย

ใช้เวลาประมาณ 10–15 นาที และใช้แพ็กเกจฟรีของ Cloudflare ได้

---

## สิ่งที่ต้องมี

1. **Node.js 22 ขึ้นไป** (แนะนำ 24) ดาวน์โหลดได้ที่ https://nodejs.org
2. **บัญชี Cloudflare** สมัครฟรีที่ https://dash.cloudflare.com/sign-up

---

## ขั้นตอน

เปิด Terminal (Mac) หรือ PowerShell (Windows) ในโฟลเดอร์โปรเจกต์นี้ แล้วรันทีละคำสั่ง

### 1. ติดตั้งแพ็กเกจ

```sh
npm ci
```

### 2. ล็อกอิน Cloudflare

```sh
npx wrangler login
```

เบราว์เซอร์จะเปิดขึ้นมา ให้กด **Allow**

### 3. สร้างฐานข้อมูล

```sh
npx wrangler d1 create msc-office
```

คำสั่งนี้จะแสดง `database_id` ออกมา (หน้าตาประมาณ `a1b2c3d4-....`)
ให้คัดลอกไปใส่ในไฟล์ `wrangler.toml` แทน `PUT-YOUR-DATABASE-ID-HERE`

### 4. สร้างตารางในฐานข้อมูล

```sh
npm run db:migrate
```

ถ้าถามยืนยัน ให้ตอบ `y`

### 5. ตั้งรหัส Admin

รันทีละบรรทัด แต่ละคำสั่งจะให้พิมพ์ค่าลงไป

```sh
npx wrangler secret put OFFICE_ADMIN_USER
npx wrangler secret put OFFICE_ADMIN_PASSWORD
npx wrangler secret put OFFICE_ADMIN_SESSION_KEY
```

- `OFFICE_ADMIN_USER` ชื่อผู้ใช้ Admin ตั้งเองได้
- `OFFICE_ADMIN_PASSWORD` รหัสผ่าน Admin ควรยาวและเดายาก
- `OFFICE_ADMIN_SESSION_KEY` คีย์สุ่มยาว ๆ สร้างได้ด้วยคำสั่ง
  `node -e "console.log(crypto.randomBytes(32).toString('hex'))"` แล้วนำผลลัพธ์มาใส่

ถ้ามีคำถามว่าจะสร้าง Worker ใหม่ไหม ให้ตอบ `y`

### 6. Deploy

```sh
npm run deploy
```

เมื่อเสร็จ จะได้ลิงก์ประมาณ `https://msc-virtual-office.<ชื่อบัญชี>.workers.dev`
นำลิงก์นี้ไปแชร์ให้คนอื่นเข้าเล่นได้เลย หน้า Admin อยู่ที่ลิงก์เดียวกันต่อท้ายด้วย `/admin`

---

## อัปเดตเกมครั้งต่อไป

แก้โค้ดเสร็จแล้วรันแค่

```sh
npm run deploy
```

ถ้ามีไฟล์ใหม่ในโฟลเดอร์ `drizzle/` (เปลี่ยนโครงสร้างฐานข้อมูล) ให้รัน `npm run db:migrate` ก่อน deploy

## ทดสอบบนเครื่องก่อนขึ้นเว็บ

```sh
npm run dev
```

แล้วเปิด http://localhost:4173 (ข้อมูลในโหมดนี้จะหายเมื่อปิดเซิร์ฟเวอร์)

## ใช้โดเมนของตัวเอง (ไม่บังคับ)

ใน Cloudflare Dashboard เข้าไปที่ **Workers & Pages → msc-virtual-office → Settings → Domains & Routes**
แล้วเพิ่มโดเมนที่ดูแลอยู่ใน Cloudflare

## ปัญหาที่อาจเจอ

| อาการ | วิธีแก้ |
|---|---|
| `database_id` ผิด หรือหา DB ไม่เจอ | ตรวจค่าใน `wrangler.toml` ให้ตรงกับที่ได้จากขั้นตอนที่ 3 |
| เกมขึ้น แต่แต้ม/แชตไม่ทำงาน | ยังไม่ได้รันขั้นตอนที่ 4 (`npm run db:migrate`) |
| เข้า `/admin` ไม่ได้ | ยังตั้ง secret ไม่ครบ 3 ค่าในขั้นตอนที่ 5 |
| `compatibility_date` error | อัปเดต wrangler ด้วย `npx wrangler@latest deploy` |
