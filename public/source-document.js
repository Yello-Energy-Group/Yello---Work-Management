const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export async function showSourceDocument(host,document,url,{page=1,onPage=()=>{},hint=''}={}){
  const isPdf=document.type==='application/pdf';
  const source=escape(url),label=escape(document.label)+' source document';
  const controls='<div class="or-pdf-controls"><button type="button" class="sales-button" data-prev-page disabled>Previous Page</button><span data-page-label role="status">Loading PDF…</span><button type="button" class="sales-button" data-next-page disabled>Next Page</button></div><div class="or-pdf-page"></div>';
  const contents=isPdf?controls:document.type?.startsWith('image/')?'<img src="'+source+'" alt="'+label+'">':'<iframe title="'+label+'" src="'+source+'" sandbox></iframe>';
  host.innerHTML='<div class="or-document-title"><strong>'+escape(document.name)+'</strong><a href="'+source+'" target="_blank" rel="noopener">Open File ↗</a></div>'+contents+(hint?'<small>'+escape(hint)+'</small>':'');
  if(!isPdf)return;
  const imageHost=host.querySelector('.or-pdf-page'),status=host.querySelector('[data-page-label]');
  const prev=host.querySelector('[data-prev-page]'),next=host.querySelector('[data-next-page]');
  const active=()=>imageHost.isConnected&&host.contains(imageHost);
  try{
    const response=await fetch(url+'?preview=info');
    const info=await response.json();
    if(!response.ok||!Number.isInteger(info.pages)||info.pages<1)throw Error(info.error||'Could not read the page count.');
    if(!active())return;
    page=Math.min(Math.max(page,1),info.pages);
    const paint=()=>{
      onPage(page);
      status.textContent='Page '+page+' of '+info.pages;
      imageHost.innerHTML='<img src="'+source+'?preview=page&amp;page='+page+'" alt="PDF source page '+page+'">';
      imageHost.scrollTop=0;
      prev.disabled=page===1;
      next.disabled=page===info.pages;
    };
    prev.onclick=()=>{page--;paint();};
    next.onclick=()=>{page++;paint();};
    paint();
  }catch(error){
    if(!active())return;
    status.textContent='Preview unavailable';
    imageHost.textContent=error.message+' Use Open File to view the source.';
  }
}
