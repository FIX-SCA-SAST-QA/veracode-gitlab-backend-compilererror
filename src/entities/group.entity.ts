import {
    Column,
    Entity,
    ManyToOne,
    JoinColumn,
    Index
} from 'typeorm';
import { Status } from '../model/Veracode';
import { Metadata } from './metadata.entity';
import { User } from './user.entity';
import { Host } from "./host.entity";

@Entity('groups')
export class Group extends Metadata {
    @Index()
    @Column({ name: 'group_id' })
    groupId!: number; // External ID

    @Column({ name: 'name' })
    name!: string;

    @Column({ name: 'web_url' })
    webUrl!: string;

    @Column({ name: 'visibility' })
    visibility!: string;

    @Column({ name: 'wiki_access_level' })
    wikiAccessLevel!: string;

    @Column({ name: 'project_creation_level' })
    projectCreationLevel!: string;

    @Column({ name: 'organization_id' })
    organizationId!: number;

    @Column({ name: 'status_message' })
    statusMessage!: string;

    @Column({ type: 'enum', enum: Status, default: Status.NULL })
    installationStatus!: string;

    @Column({ name: 'path', nullable: true })
    path?: string;

    @Column({ name: 'veracode_project_id', nullable: true })
    veracodeProjectId?: number;

    @Column({ name: 'webhook_id', nullable: true })
    webhookId?: number;

    @Column({ name: 'installation_id', nullable: false })
    installationId!: string;

    @Column({ name: 'veracode_organization_id', nullable: false })
    veracodeOrganizationId!: string;

    //FK references primary key id
    @ManyToOne(() => User, user => user.groups, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'user_db_id', referencedColumnName: 'id' })
    user!: User;

    // Optional host for cloud cases
    @ManyToOne(() => Host, host => host.groups, {onDelete: 'CASCADE', nullable: true})
    @JoinColumn({name: 'host_id', referencedColumnName: 'id'})
    host?: Host | null;
}
