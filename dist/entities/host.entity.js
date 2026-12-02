"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.Host = void 0;
const typeorm_1 = require("typeorm");
const metadata_entity_1 = require("./metadata.entity");
const user_entity_1 = require("./user.entity");
const group_entity_1 = require("./group.entity");
let Host = class Host extends metadata_entity_1.Metadata {
};
exports.Host = Host;
__decorate([
    (0, typeorm_1.Column)({ name: 'name', nullable: false }),
    __metadata("design:type", String)
], Host.prototype, "name", void 0);
__decorate([
    (0, typeorm_1.Index)(),
    (0, typeorm_1.Column)({ name: 'veracode_organization_id', nullable: false }),
    __metadata("design:type", String)
], Host.prototype, "veracodeOrganizationId", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'region', nullable: false }),
    __metadata("design:type", String)
], Host.prototype, "region", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'version', nullable: true }),
    __metadata("design:type", String)
], Host.prototype, "version", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'api_url', nullable: false }),
    __metadata("design:type", String)
], Host.prototype, "apiUrl", void 0);
__decorate([
    (0, typeorm_1.Index)(),
    (0, typeorm_1.Column)({ name: 'installation_id', nullable: false }),
    __metadata("design:type", String)
], Host.prototype, "installationId", void 0);
__decorate([
    (0, typeorm_1.OneToMany)(() => group_entity_1.Group, group => group.host),
    __metadata("design:type", Array)
], Host.prototype, "groups", void 0);
__decorate([
    (0, typeorm_1.OneToMany)(() => user_entity_1.User, user => user.host),
    __metadata("design:type", Array)
], Host.prototype, "users", void 0);
exports.Host = Host = __decorate([
    (0, typeorm_1.Entity)('host')
], Host);
