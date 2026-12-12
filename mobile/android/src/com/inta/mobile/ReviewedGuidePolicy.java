package com.inta.mobile;

import java.net.URI;
import java.net.URISyntaxException;
import java.util.Arrays;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/** Offline projection for a documentation link only; it cannot execute a tool. */
final class ReviewedGuidePolicy {
    static final List<String> HOSTS = Collections.unmodifiableList(Arrays.asList("Windows","Linux","macOS"));
    static final List<String> CHECKS = Collections.unmodifiableList(Arrays.asList("working-copy-confirmed","healthy-output-confirmed","original-left-unmodified"));
    static final class Tool {
        final String id,name,mode,guide;
        final List<String> platforms;
        Tool(String id,String name,String mode,String guide,List<String> platforms) {
            this.id=id;this.name=name;this.mode=mode;this.guide=guide;this.platforms=platforms;
        }
    }
    private ReviewedGuidePolicy() {}
    static boolean offersStep(boolean current,String risk,String slot,List<String> requires) {
        return current && "technician-review".equals(risk)
            && slot!=null && slot.matches("[a-z0-9](?:[a-z0-9-]{0,95})")
            && requires.size()==CHECKS.size() && new LinkedHashSet<>(requires).containsAll(CHECKS);
    }
    static Tool choose(boolean current,String risk,String slot,List<String> requires,
                       String host,Set<String> confirmed,List<Tool> ordered) {
        if(!offersStep(current,risk,slot,requires)||!HOSTS.contains(host)||!confirmed.containsAll(CHECKS))return null;
        for(Tool tool:ordered) {
            if(tool.id!=null && tool.id.matches("[a-z0-9](?:[a-z0-9-]{0,62})")
                && tool.name!=null && !tool.name.trim().isEmpty() && tool.name.length()<=160
                && "documentation-only".equals(tool.mode) && tool.platforms.contains(host)
                && isPublicGuide(tool.guide))return tool;
        }
        return null;
    }
    static boolean isPublicGuide(String text) {
        if(text==null||text.length()>512)return false;
        try {
            URI uri=new URI(text);String host=uri.getHost(),path=uri.getRawPath();
            if(!"https".equals(uri.getScheme())||host==null||!host.matches("[A-Za-z][A-Za-z0-9.-]*\\.[A-Za-z]{2,}")
                || uri.getRawUserInfo()!=null||uri.getPort()!=-1||uri.getRawQuery()!=null||uri.getRawFragment()!=null
                || path==null||!path.matches("/[A-Za-z0-9._~/-]+")||path.contains("//")
                || !uri.normalize().equals(uri))return false;
            String lower=host.toLowerCase(Locale.ROOT);
            return !lower.endsWith(".local")&&!lower.endsWith(".localhost")&&!lower.endsWith(".internal");
        }catch(URISyntaxException invalid){return false;}
    }
}
