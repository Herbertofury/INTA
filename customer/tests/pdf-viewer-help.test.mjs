import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildHelpGuide,inferCategory,safeHelpURL,SOURCES} from '../help-data.mjs';

test('only PDF opening and display symptoms route to the PDF guide',()=>{
  for(const issue of ['The PDF opens to a blank page in Chrome','I cannot open a PDF attachment in Outlook','Acrobat says the PDF is damaged','PDF viewer shows a blank preview'])
    assert.equal(inferCategory(issue),'pdf-viewer',issue);
  for(const issue of ['I cannot print a PDF','A scam pop-up tells me to download a PDF','I lost my PDF files','My PDF is too large to email','How do I convert Word to PDF?'])
    assert.notEqual(inferCategory(issue),'pdf-viewer',issue);
});
test('PDF help isolates one file or viewer without uploading or overwriting files',()=>{
 const g=buildHelpGuide({issue:'The PDF is blank in my browser'});
 const text=JSON.stringify(g);
 assert.deepEqual(g.steps.map(x=>x.id),['pdf-compare','pdf-local-copy','pdf-result']);
 assert.match(text,/another known-good PDF/);
 assert.match(text,/Save a separate local copy/);
 assert.match(text,/Do not upload private PDFs/);
 assert.match(text,/Do not disable Protected Mode/);
 assert.match(text,/Do not send the private PDF/);
});
test('only the verified Adobe help route is allowed',()=>{
 assert.equal(safeHelpURL(SOURCES.adobePdf?.url),'https://helpx.adobe.com/acrobat/desktop/troubleshoot/pdf-viewing-and-editing-issues/cant-open-pdf.html');
 assert.equal(safeHelpURL('https://helpx.adobe.com/other'),null);
 assert.equal(safeHelpURL('https://helpx.adobe.com.example.com/acrobat/desktop/troubleshoot/pdf-viewing-and-editing-issues/cant-open-pdf.html'),null);
});
