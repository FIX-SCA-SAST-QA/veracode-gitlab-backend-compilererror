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
exports.User = void 0;
const typeorm_1 = require("typeorm");
const Veracode_1 = require("../model/Veracode");
const group_entity_1 = require("./group.entity");
const metadata_entity_1 = require("./metadata.entity");
const host_entity_1 = require("./host.entity");
let User = class User extends metadata_entity_1.Metadata {
};
exports.User = User;
__decorate([
    (0, typeorm_1.Index)(),
    (0, typeorm_1.Column)({ name: "user_id", type: "varchar", length: 100 }),
    __metadata("design:type", String)
], User.prototype, "userId", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'installation_id', type: 'varchar', length: 255 }),
    __metadata("design:type", String)
], User.prototype, "installationId", void 0);
__decorate([
    (0, typeorm_1.Column)({ type: 'enum', enum: Veracode_1.Region, default: Veracode_1.Region.US }),
    __metadata("design:type", String)
], User.prototype, "region", void 0);
__decorate([
    (0, typeorm_1.Column)({ type: 'enum', enum: Veracode_1.Status, default: Veracode_1.Status.NULL }),
    __metadata("design:type", String)
], User.prototype, "installationStatus", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'scm_url', type: 'varchar', length: 255, nullable: true }),
    __metadata("design:type", String)
], User.prototype, "scmUrl", void 0);
__decorate([
    (0, typeorm_1.Column)({ name: 'veracode_organization_id', type: 'varchar', length: 255 }),
    __metadata("design:type", String)
], User.prototype, "veracodeOrganizationId", void 0);
__decorate([
    (0, typeorm_1.OneToMany)(() => group_entity_1.Group, group => group.user),
    __metadata("design:type", Array)
], User.prototype, "groups", void 0);
__decorate([
    (0, typeorm_1.ManyToOne)(() => host_entity_1.Host, host => host.users, { onDelete: 'CASCADE', nullable: true }),
    (0, typeorm_1.JoinColumn)({ name: 'host_id', referencedColumnName: 'id' }),
    __metadata("design:type", Object)
], User.prototype, "host", void 0);
exports.User = User = __decorate([
    (0, typeorm_1.Entity)('users')
], User);
