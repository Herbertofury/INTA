package com.inta.mobile;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Collections;

/** Host-side acceptance uses the same exact URL policy as the Android view. */
public final class ReviewedGuidePolicyTest {
    static void require(boolean ok,String message) {
        if(!ok)throw new AssertionError(message);
    }
    public static void main(String[] args) throws Exception {
        require(args.length==1,"golden recovery revisions required");
        var rows=Files.readAllLines(Path.of(args[0]),StandardCharsets.UTF_8);
        final List<String> required=ReviewedGuidePolicy.CHECKS;
        final var confirmed=new LinkedHashSet<>(required);
        for(String row:rows) {
            String[] cells=row.split("\t",-1);
            require(cells.length==8,"malformed golden");
            require(Integer.parseInt(cells[0]) > 0 && !cells[7].trim().isEmpty(), "invalid published step witness");
            String expectedUrl=cells[5];
            var platforms=Arrays.asList(cells[2].split(","));
            var item=new ReviewedGuidePolicy.Tool(cells[3],cells[4],cells[6],cells[5],Arrays.asList(cells[2].split(",")));
            var list=List.of(item);
            for(String host:ReviewedGuidePolicy.HOSTS) {
                var resolved=ReviewedGuidePolicy.choose(true,"technician-review",cells[1],required,host,confirmed,list);
                require(platforms.contains(host) ? resolved==item && resolved.guide.equals(expectedUrl)
                    : resolved==null, "wrong primary for "+host);
            }
            require(ReviewedGuidePolicy.choose(true,"technician-review",cells[1],required,"Android",confirmed,list)==null,"phone wrongly treated as host");
            require(ReviewedGuidePolicy.choose(true,"technician-review",cells[1],required,"unknown",confirmed,list)==null,"host undetermined but linked");
            require(ReviewedGuidePolicy.choose(false,"technician-review",cells[1],required,"Windows",confirmed,list)==null,"history/withdrawn link");
            for(String missing:required) {
                final var partial=new LinkedHashSet<>(confirmed);partial.remove(missing);
                require(ReviewedGuidePolicy.choose(true,"technician-review",cells[1],required,"Windows",partial,list)==null,"missing prerequisite was admitted");
            }
            require(ReviewedGuidePolicy.choose(true,"stop-and-preserve",cells[1],required,"Windows",confirmed,list)==null,"stop step attached link");
            require(ReviewedGuidePolicy.choose(true,"technician-review",null,required,"Windows",confirmed,list)==null,"unbound step attached link");
            require(ReviewedGuidePolicy.choose(true,"technician-review",cells[1],Collections.emptyList(),"Windows",confirmed,list)==null,"insufficient contract");
        }
        var alternate=new ReviewedGuidePolicy.Tool("alt","An authored alternate","documentation-only",
            "https://www.cgsecurity.org/wiki/PhotoRec_Step_By_Step",List.of("Linux"));
        var wrongHost=new ReviewedGuidePolicy.Tool("win","An authored primary","documentation-only",
            "https://www.cgsecurity.org/wiki/TestDisk_Step_By_Step",List.of("Windows"));
        require(ReviewedGuidePolicy.choose(true,"technician-review","a",required,"Linux",confirmed,List.of(wrongHost,alternate))==alternate,
            "valid platform alternative not chosen");
        require(ReviewedGuidePolicy.choose(true,"technician-review","a",required,"macOS",confirmed,List.of(wrongHost,alternate))==null,
            "unsupported platform invented a link");
        require(!ReviewedGuidePolicy.isPublicGuide("http://cgsecurity.org/wiki/TestDisk")&&
                !ReviewedGuidePolicy.isPublicGuide("https://localhost/wiki/TestDisk")&&
                !ReviewedGuidePolicy.isPublicGuide("https://127.0.0.1/docs")&&
                !ReviewedGuidePolicy.isPublicGuide("https://cgsecurity.org/wiki/TestDisk?popup=1")&&
                !ReviewedGuidePolicy.isPublicGuide("https://cgsecurity.org/wiki/../docs")&&
                !ReviewedGuidePolicy.isPublicGuide("https://u@cgsecurity.org/wiki/docs"),"overbroad browser URL");
        System.out.println("PASS bundled preview policy: exact approved guide and declared recovery platforms, no missing prerequisite/stop/history/withdrawn/Android links, no wrong alt or invalid URL. Host JVM policy, not Android runtime.");
    }
}
