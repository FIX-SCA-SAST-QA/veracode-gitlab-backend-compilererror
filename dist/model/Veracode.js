"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.Status = exports.Region = void 0;
var Region;
(function (Region) {
    Region["US"] = "US";
    Region["EU"] = "EU";
    Region["COM"] = "COM";
})(Region || (exports.Region = Region = {}));
var Status;
(function (Status) {
    Status["Success"] = "Success";
    Status["Failed"] = "Failed";
    Status["InProgress"] = "InProgress";
    Status["UnInstalled"] = "UnInstalled";
    Status["NULL"] = "";
})(Status || (exports.Status = Status = {}));
