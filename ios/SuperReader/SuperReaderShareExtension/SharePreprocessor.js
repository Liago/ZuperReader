// Run by Safari when the user shares the current page to SuperReader
// (NSExtensionJavaScriptPreprocessingFile). It hands over the HTML of the
// page the user is already looking at, so sites that block automated readers
// can still be saved in full: the user's own browser loaded the page.
var SharePreprocessor = function () {};

SharePreprocessor.prototype = {
    run: function (args) {
        args.completionFunction({
            url: document.URL,
            title: document.title,
            html: document.documentElement.outerHTML
        });
    },
    finalize: function (args) {}
};

var ExtensionPreprocessingJS = new SharePreprocessor();
