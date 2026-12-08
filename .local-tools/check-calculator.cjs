const {chromium}=require("C:/Users/Admin/AppData/Local/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright");
const assert=require("node:assert/strict");
const fs=require("node:fs");
(async()=>{
 const browser=await chromium.launch({headless:true});
 try {
 const page=await browser.newPage({viewport:{width:1280,height:1000}});
 await page.goto("http://localhost:3100/giai-toa-ung-suat");
 await page.getByLabel("Mục tính toán").waitFor();
 await page.evaluate(()=>{window.print=()=>{window.reportHtml=document.querySelector("#stress-print-report").outerHTML;};});
 for(const mode of ["ATW","FBW","SINGLE","BUFFER"]){
 await page.getByLabel("Mục tính toán").selectOption(mode);
 assert.equal(await page.getByRole("heading",{name:"Bảng đối chiếu giãn dài · mẫu 60R2"}).count(),mode==="BUFFER"?1:0);
assert.equal(await page.getByLabel("Khe hở hàn ATW Ga").count(),mode==="ATW"?1:0);
 assert.equal(await page.getByLabel("Bù hàn FBW").count(),mode==="FBW"?1:0);
 assert.equal(await page.getByLabel("Chuyển vị mốc trong Mt").count(),mode==="BUFFER"?0:1);
 assert.equal(await page.getByRole("heading",{name:"KÉO (nhiệt độ giảm)",exact:true}).count(),1);
 assert.equal(await page.getByRole("heading",{name:"NÉN (nhiệt độ tăng)",exact:true}).count(),1);
 assert.doesNotMatch(await page.locator("body").innerText(),/K26 =|EAα|Công thức \/ ô nguồn|K60 =/);
 if(mode==="BUFFER") { await page.screenshot({path:"D:/Duanthanhphat/.local-tools/60r2-buffer.png",fullPage:true}); assert.match(await page.locator("body").innerText(),/0,2467/); assert.match(await page.locator("body").innerText(),/0,6356/); }
await page.getByRole("button",{name:"In A4",exact:true}).click();
 await page.evaluate(()=>document.body.insertAdjacentHTML("beforeend",window.reportHtml));
 await page.emulateMedia({media:"print"});
 const pdf=await page.pdf({preferCSSPageSize:true,printBackground:true});
 const pages=(pdf.toString("latin1").match(/\/Type\s*\/Page\b/g)||[]).length;
 assert.equal(pages,1,mode+" must fit one A4 page");
 fs.writeFileSync("D:/Duanthanhphat/.local-tools/print-"+mode+".pdf",pdf);
 await page.evaluate(()=>document.querySelector("#stress-print-report").remove());
 await page.emulateMedia({media:"screen"});
 console.log(mode+": fields, results, formula hiding, one-page PDF passed");
 }
 await page.getByLabel("Mục tính toán").selectOption("ATW");
 await page.getByLabel("Khe hở hàn ATW Ga").fill("");
 assert.equal(await page.getByRole("alert").filter({hasText:"Vui lòng nhập"}).count(),1);
 await page.getByLabel("Mục tính toán").selectOption("FBW");
 assert.equal(await page.getByRole("alert").filter({hasText:"Vui lòng nhập"}).count(),0);
 await page.setViewportSize({width:390,height:844});
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
 console.log("Hidden invalid fields and mobile overflow passed");
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
