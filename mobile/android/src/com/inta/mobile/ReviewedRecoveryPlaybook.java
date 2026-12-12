package com.inta.mobile;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Typeface;
import android.net.Uri;
import android.view.View;
import android.widget.AdapterView;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.CheckBox;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.Spinner;
import android.widget.TextView;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

import org.json.JSONArray;
import org.json.JSONObject;

/** Reads the shared build-pinned archive offline. Only an explicit, gated
 *  documentation click can hand an exact reviewed HTTPS URL to the browser. */
final class ReviewedRecoveryPlaybook {
    private static final String ASSET = "inta-reviewed-fix.json";
    static final String RELEASE = ReviewedRecoveryRelease.SHA256;
    private static final int LIMIT = 600 * 1024;
    private static final class Edition {
        final String digest;
        final int revision;
        final String state;
        final JSONObject plan;
        Edition(String digest, int revision, String state, JSONObject plan) {
            this.digest=digest; this.revision=revision; this.state=state; this.plan=plan;
        }
    }

    private ReviewedRecoveryPlaybook() {}
    private static byte[] bounded(InputStream stream) throws IOException {
        ByteArrayOutputStream bytes=new ByteArrayOutputStream();
        byte[] chunk=new byte[4096];
        int n;
        while((n=stream.read(chunk))!=-1) {
            if(bytes.size()+n>LIMIT) throw new IOException("Review exceeded size limit");
            bytes.write(chunk,0,n);
        }
        return bytes.toByteArray();
    }
    private static String sha(byte[] bytes) throws Exception {
        byte[] digest=MessageDigest.getInstance("SHA-256").digest(bytes);
        StringBuilder text=new StringBuilder(digest.length*2);
        for(byte b:digest){ text.append(Character.forDigit((b&255)>>>4,16)); text.append(Character.forDigit(b&15,16)); }
        return text.toString();
    }
    static void open(Activity owner, Runnable finished) {
        // Invoke from the field-guide asset worker, never from the UI event thread.
        List<Edition> archive=new ArrayList<>();
        try(InputStream stream=owner.getAssets().open(ASSET)) {
            byte[] bytes=bounded(stream);
            if(!RELEASE.equals(sha(bytes)))throw new IOException("Bundled review cannot be authenticated");
            JSONObject bundle=new JSONObject(new String(bytes,StandardCharsets.UTF_8));
            if(bundle.getInt("schemaVersion")!=1 || !"failing-drive".equals(bundle.getString("fixId")))throw new IOException("Unsupported recovery playbook format");
            String latest=bundle.getString("latest");
            JSONObject records=bundle.getJSONObject("revisions");
            if(records.length()==0 || records.length()>17)throw new IOException("Unsupported revision history");
            for(java.util.Iterator<String> keys=records.keys();keys.hasNext();) {
                String key=keys.next();
                JSONObject row=records.getJSONObject(key);
                String declared=row.getString("state");
                if(!key.matches("[0-9a-f]{64}") || row.getInt("schemaVersion")!=1 || !"none".equals(row.getString("actionAuthority")) ||
                    (!"active".equals(declared) && !"withdrawn".equals(declared)))throw new IOException("Malformed review edition");
                archive.add(new Edition(key,row.getInt("revision"),"withdrawn".equals(declared)?"withdrawn":
                    latest.equals(key)?"current":"historical",row.getJSONObject("playbook")));
            }
            archive.sort(Comparator.comparingInt((Edition e)->e.revision).reversed());
            if(!latest.equals(archive.get(0).digest))throw new IOException("Latest review not available");
            for(int i=0;i<archive.size();i++)if(archive.get(i).revision!=archive.size()-i)throw new IOException("Review chain has gaps");
            owner.runOnUiThread(()->{
                finished.run();
                if(!owner.isFinishing()&&!owner.isDestroyed())choose(owner,archive);
            });
        } catch(Exception unavailable) {
            owner.runOnUiThread(()->{
                finished.run();
                if(!owner.isFinishing()&&!owner.isDestroyed())
                    new AlertDialog.Builder(owner).setTitle("Recovery playbook unavailable")
                        .setMessage("This bundle could not be verified. No online lookup was attempted.")
                        .setPositiveButton("Close",null).show();
            });
        }
    }
    private static void choose(Activity owner, List<Edition> archive){
        List<String> names=new ArrayList<>();
        for(Edition e:archive)names.add("Revision "+e.revision+" ("+editionLabel(e)+")");
        new AlertDialog.Builder(owner).setTitle("Reviewed recovery playbook")
            .setItems(names.toArray(new String[0]),(d,n)->{if(n>=0&&n<archive.size())read(owner,archive.get(n));})
            .setNegativeButton("Close",null).show();
    }
    private static String editionLabel(Edition e) {
        if("current".equals(e.state))return "current in this bundle";
        return "withdrawn".equals(e.state)?"withdrawn • read-only":"historical • read-only";
    }
    private static List<String> list(JSONArray rows,int bound) throws Exception {
        if(rows.length()>bound)throw new IOException("Too many record lines");
        List<String> result=new ArrayList<>();
        for(int i=0;i<rows.length();i++) {
            String line=rows.getString(i);
            if(line.length()>6000)throw new IOException("Review text exceeds display bound");
            result.add(line);
        }
        return result;
    }
    private static int dp(Activity owner,int n) {
        return Math.round(owner.getResources().getDisplayMetrics().density*n);
    }
    private static TextView text(Activity owner,LinearLayout panel,String value,boolean header) throws Exception {
        if(value.length()>64000)throw new IOException("Playbook exceeds display bound");
        TextView line=new TextView(owner);
        line.setText(value);line.setTextSize(header?17:15);
        line.setTextIsSelectable(true);
        line.setPadding(0,dp(owner,header?12:3),0,dp(owner,header?4:6));
        if(header)line.setTypeface(Typeface.DEFAULT,Typeface.BOLD);
        panel.addView(line,new LinearLayout.LayoutParams(-1,-2));
        return line;
    }
    private static void section(Activity owner,LinearLayout panel,String title,JSONArray rows) throws Exception {
        text(owner,panel,title,true);
        for(String line:list(rows,30))text(owner,panel,line,false);
    }
    private static ReviewedGuidePolicy.Tool tool(JSONObject row) throws Exception {
        return new ReviewedGuidePolicy.Tool(row.getString("id"),row.getString("name"),row.getString("mode"),
            row.getString("officialGuide"),list(row.getJSONArray("platforms"),8));
    }
    private static String checkLabel(String code) {
        if("working-copy-confirmed".equals(code))return "I have confirmed a healthy working copy";
        if("healthy-output-confirmed".equals(code))return "I have confirmed a separate, healthy recovery destination";
        if("original-left-unmodified".equals(code))return "The original is left untouched";
        return "Confirm prerequisite: "+code;
    }
    private static void guide(Activity owner,LinearLayout panel,Edition edition,JSONObject step,JSONObject slot) throws Exception {
        final String key=step.getString("toolSlot"),risk=step.getString("risk");
        final List<String> requires=list(step.getJSONArray("requires"),8);
        final boolean current="current".equals(edition.state);
        final List<ReviewedGuidePolicy.Tool> ordered=new ArrayList<>();
        ordered.add(tool(slot.getJSONObject("primary")));
        JSONArray alternates=slot.getJSONArray("alternates");
        if(alternates.length()>8)throw new IOException("Too many alternative guides");
        for(int i=0;i<alternates.length();i++)ordered.add(tool(alternates.getJSONObject(i)));
        text(owner,panel,"Reviewed reference: "+ordered.get(0).name,true);
        if(!ReviewedGuidePolicy.offersStep(current,risk,key,requires)) {
            text(owner,panel,current?"This edition has no supported action at this step.":"Saved for history only. No guide link is offered for this revision.",false);
            for(String requirement:requires)text(owner,panel,"Requires: "+checkLabel(requirement),false);
            return;
        }
        text(owner,panel,"Documentation for the computer doing recovery. This phone will not download or run a recovery tool.",false);
        final Spinner platform=new Spinner(owner);
        platform.setContentDescription("Recovery computer platform");
        platform.setMinimumHeight(dp(owner,44));
        List<String> places=new ArrayList<>();
        places.add("Choose the recovery computer");
        places.addAll(ReviewedGuidePolicy.HOSTS);
        ArrayAdapter<String> adapter=new ArrayAdapter<>(owner,android.R.layout.simple_spinner_item,places);
        adapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        platform.setAdapter(adapter);
        panel.addView(platform,new LinearLayout.LayoutParams(-1,-2));
        final List<CheckBox> boxes=new ArrayList<>();
        for(String requirement:requires) {
            CheckBox box=new CheckBox(owner);box.setText(checkLabel(requirement));box.setMinHeight(dp(owner,44));
            boxes.add(box);panel.addView(box,new LinearLayout.LayoutParams(-1,-2));
        }
        final TextView status=text(owner,panel,"Confirm the prerequisites and choose the recovery computer to show the guide.",false);
        status.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        final Button open=new Button(owner);open.setText("Open official guide");open.setMinHeight(dp(owner,44));open.setEnabled(false);
        panel.addView(open,new LinearLayout.LayoutParams(-1,-2));
        final java.util.function.Supplier<ReviewedGuidePolicy.Tool> selected=()->{
            Set<String> accepted=new LinkedHashSet<>();
            for(int i=0;i<boxes.size();i++)if(boxes.get(i).isChecked())accepted.add(requires.get(i));
            Object selectedHost=platform.getSelectedItem();
            return ReviewedGuidePolicy.choose(current,risk,key,requires,String.valueOf(selectedHost),accepted,ordered);
        };
        final Runnable update=()->{
            ReviewedGuidePolicy.Tool available=selected.get();
            if(available==null) {
                open.setEnabled(false);open.setText("Open official guide");
                boolean all=true;
                for(CheckBox box:boxes)all&=box.isChecked();
                status.setText(all&&platform.getSelectedItemPosition()>0
                    ?"No reviewed documentation is available for that recovery computer."
                    :"Confirm the prerequisites and choose the recovery computer to show the guide.");
            } else {
                open.setText("Open "+available.name+" official guide");open.setEnabled(true);
                status.setText((available==ordered.get(0)?"Primary reviewed guide":"Reviewed alternative")
                    +" for "+platform.getSelectedItem()+". Opens in your browser; internet or a cached copy is needed there.\n"+available.guide);
            }
        };
        platform.setOnItemSelectedListener(new AdapterView.OnItemSelectedListener(){
            @Override public void onItemSelected(AdapterView<?> view,View row,int selectedIndex,long id){update.run();}
            @Override public void onNothingSelected(AdapterView<?> view){update.run();}
        });
        for(CheckBox box:boxes)box.setOnCheckedChangeListener((view,checked)->update.run());
        open.setOnClickListener(view->{
            ReviewedGuidePolicy.Tool verified=selected.get();
            if(verified==null){update.run();return;}
            try {
                owner.startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(verified.guide))
                    .addCategory(Intent.CATEGORY_BROWSABLE));
            } catch(ActivityNotFoundException|SecurityException unavailable) {
                status.setText("No browser could open this guide. The bundled playbook is still available.\n"+verified.guide);
            }
        });
    }
    private static void read(Activity owner,Edition e){
        try {
            final JSONObject doc=e.plan;
            if(!"failing-drive".equals(doc.getString("fixId")))throw new IOException("Unexpected playbook");
            final LinearLayout panel=new LinearLayout(owner);
            panel.setOrientation(LinearLayout.VERTICAL);
            panel.setPadding(dp(owner,18),dp(owner,8),dp(owner,18),dp(owner,16));
            text(owner,panel,"Revision "+e.revision+" • "+editionLabel(e),true);
            text(owner,panel,"Bundled Mobile preview • "+e.digest.substring(0,12)
                +". Steps work offline. Latest online version and adoption on other products are not checked.",false);
            text(owner,panel,"Start here",true);text(owner,panel,doc.getString("startHere"),false);
            JSONArray steps=doc.getJSONArray("steps");
            if(steps.length()<1||steps.length()>30)throw new IOException("Invalid steps");
            for(int i=0;i<steps.length();i++){
                JSONObject step=steps.getJSONObject(i);
                text(owner,panel,(i+1)+". "+step.getString("title"),true);
                text(owner,panel,step.getString("instruction"),false);
                if("stop-and-preserve".equals(step.getString("risk")))text(owner,panel,"Stop and preserve",false);
                if(step.isNull("toolSlot")){
                    for(String requirement:list(step.getJSONArray("requires"),8))
                        text(owner,panel,"Requires: "+checkLabel(requirement),false);
                }else{
                    guide(owner,panel,e,step,doc.getJSONObject("toolSlots").getJSONObject(step.getString("toolSlot")));
                }
            }
            JSONArray branches=doc.getJSONArray("branches");
            if(branches.length()>30)throw new IOException("Invalid branches");
            text(owner,panel,"If conditions change",true);
            for(int i=0;i<branches.length();i++){
                JSONObject branch=branches.getJSONObject(i);
                text(owner,panel,branch.getString("when")+" "+branch.getString("action"),false);
            }
            section(owner,panel,"Verify the result",doc.getJSONArray("verification"));
            section(owner,panel,"When to stop",doc.getJSONArray("stopIf"));
            text(owner,panel,"Fallback",true);text(owner,panel,doc.getString("fallback"),false);
            ScrollView scroll=new ScrollView(owner);scroll.addView(panel);
            new AlertDialog.Builder(owner).setTitle(doc.getString("title")).setView(scroll).setPositiveButton("Close",null).show();
        }catch(Exception unavailable){
            new AlertDialog.Builder(owner).setTitle("Review unavailable").setMessage("This edition cannot be displayed. Nothing was run.")
                .setPositiveButton("Close",null).show();
        }
    }
}
